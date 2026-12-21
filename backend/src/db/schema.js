import { pgTable, varchar, integer, timestamp, uuid, text, pgEnum, index, primaryKey, boolean, unique, uniqueIndex, smallint, check, char, pgPolicy } from "drizzle-orm/pg-core"
import { CHECK_STATUS, ERROR_TYPES } from "./enums.js"
import { sql } from "drizzle-orm"
import { validateUrl } from "../../utils/validators.js"
import { dashboardUser } from "./roles.js"
import { currentUserId } from "./guc.js"

export const check_status_enum = pgEnum("check_status_enum", CHECK_STATUS)
export const error_type_enum = pgEnum("error_type_enum", ERROR_TYPES)

// roles and permissions
export const roles = pgTable("roles", {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 100 }).notNull().unique(),
})

export const perms = pgTable("permissions", {
    id: uuid("id").defaultRandom().primaryKey(),
    action: varchar("action", { length: 100 }).notNull().unique(),
})

export const roles_perms = pgTable("role_permissions", {
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    permId: uuid("perm_id").notNull().references(() => perms.id, { onDelete: "cascade" }),
},
    (table) => [primaryKey({ columns: [table.roleId, table.permId] })]
)

// users and organizations
export const orgs = pgTable("organizations", {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const users = pgTable("users", {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 255 }).unique().notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
},
    (table) => [check("users_email_lowercase_check", sql`${table.email} = lower(btrim(${table.email}))`)]
)

export const membership = pgTable("membership", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    orgId: uuid("organization_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "restrict" }),
    roleVer: integer("role_ver").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
},
    (table) => [
        primaryKey({ columns: [table.orgId, table.userId] }),
        index("membership_user_id_index").on(table.userId)
    ]
)

// monitors and checks
export const monitors = pgTable("monitors", {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("organization_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    disabled: boolean("disabled").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    intervalSec: integer("interval_seconds").notNull().default(60),
    timeoutMs: integer("timeout_ms").notNull().default(10000),
    strictSuccess: boolean("strict_success").notNull().default(false),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
    openIncidentId: uuid('open_incident_id').references(() => incidents.id, { onDelete: 'set null' }),
},
    (table) => [
        unique("monitors_org_id_url_unique").on(table.orgId, table.url),
        check("monitors_url_format_check", sql`${table.url} ~* '^https?://[^\\s/?#@]+([/?#]\\S*)?$' AND char_length(${table.url}) <= 2048`),
        check("monitors_interval_seconds_range_check", sql`${table.intervalSec} BETWEEN 60 AND 86400`),
        check("monitors_timeout_ms_range_check", sql`${table.timeoutMs} BETWEEN 1000 AND 60000`),
        check("monitors_timeout_lt_interval_check", sql`${table.timeoutMs} <= (${table.intervalSec} * 500)`),
        index("monitors_currently_active_for_check_index")
            .on(table.nextCheckAt)
            .where(sql`${table.disabled} = false`),
        pgPolicy('monitors_org_isolation', {
            as: 'permissive',
            for: 'all',
            to: dashboardUser,
            using: sql`organization_id IN (
                    SELECT organization_id FROM membership
                    WHERE user_id = ${currentUserId}
                )`,
            withCheck: sql`organization_id IN (
                    SELECT organization_id FROM membership
                    WHERE user_id = ${currentUserId}
                )`,
        }),
    ]
)

export const checks = pgTable("checks", {
    monitorId: uuid("monitor_id").references(() => monitors.id, { onDelete: "restrict" }).notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    status: check_status_enum("status").notNull(),
    latency: integer("latency_ms"),
    errorType: error_type_enum("error_type"),
    httpStatus: smallint("http_status"),
    errorMessage: text("error_message"),
},
    (table) => [
        primaryKey({ columns: [table.monitorId, table.checkedAt] }),
        pgPolicy('checks_org_isolation', {
            as: 'permissive',
            for: 'select',
            to: dashboardUser,
            using: sql`monitor_id IN (SELECT id FROM monitors)`,
        }),
    ]
)

export const incidents = pgTable("incidents", {
    id: uuid("id").defaultRandom().primaryKey(),
    monitorId: uuid("monitor_id").notNull().references(() => monitors.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    errorType: error_type_enum("error_type").notNull(),
    httpStatus: smallint("http_status"),
    errorMessage: text("error_message"),
    notes: text("notes"),
},
    (table) => [
        uniqueIndex("incidents_one_open_incident_per_monitor")
            .on(table.monitorId)
            .where(sql`${table.endedAt} IS NULL`),
        pgPolicy('incidents_org_isolation', {
            as: 'permissive',
            for: 'select',
            to: dashboardUser,
            using: sql`monitor_id IN (SELECT id FROM monitors)`,
        }),
    ]
)

// tokens and sessions
export const refreshTokens = pgTable("refresh_tokens", {
    tokenHash: char("token_hash", { length: 64 }).primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
},
    (table) => [
        index("refresh_tokens_expires_at_index").on(table.expiresAt),
        index("refresh_tokens_user_id_index").on(table.userId),
    ]
)
