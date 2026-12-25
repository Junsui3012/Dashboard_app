import { asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { db } from "../src/db/db.js"
import { checks, incidents, monitors, orgs, perms, roles, users } from "../src/db/schema.js"
import { withUserId } from "../src/db/guc.js"

const getRows_test = async () => {
    return (await db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public';`)).rows
}

export const assertTestDatabase = async () => {
    const curDb = await (await db.execute(sql`SELECT current_database() AS name`)).rows[0].name
    if (!curDb.endsWith('_test')) throw new Error(`Not using test database! using: ${curDb}`)
}

export const arbitrary_org_id = "0968d004-a9d2-4d14-a7e2-cf4d03587282"

export const tables = (await getRows_test()).reduce((lst, val) => {
    lst.push(val['table_name'])
    return lst
}, [])

export const clearTable_test = async (table_name) => {
    return await db.execute(sql`DELETE FROM ${sql.identifier(table_name)}`)
}

export const truncateTable_test = async (table_name, { cascade = true } = {}) => {
    await assertTestDatabase()
    await db.execute(sql`TRUNCATE TABLE ${sql.identifier(table_name)} ${sql.raw(cascade ? 'CASCADE' : '')}`)
}

export const truncateTables_test = async () => {
    await assertTestDatabase()
    await Promise.allSettled([
        db.execute(sql`TRUNCATE TABLE ${users} CASCADE`),
        db.execute(sql`TRUNCATE TABLE ${orgs} CASCADE`),
        db.execute(sql`TRUNCATE TABLE ${roles} CASCADE`),
        db.execute(sql`TRUNCATE TABLE ${perms} CASCADE`),
    ])
}

export const getChecks_test = async () => {
    return await db.select().from(checks)
}

export const getChecksFor_test = async (monitor_id) => {
    return await db.select().from(checks).where(eq(checks.monitorId, monitor_id))
}

export const alignChecksNow_test = async () => {
    await assertTestDatabase()
    return await db.update(monitors).set({ nextCheckAt: sql`now()` })
}

export const clearMonitors_test = async () => {
    return await db.delete(monitors).returning()
}

export const deleteMonitor_test = async (id) => {
    return (await db.delete(monitors).where(eq(monitors.id, id)).returning())[0]
}

export const insertMonitors_test = async (...vals) => {
    return await db.insert(monitors).values([...vals]).returning()
}

export const getMonitors_test = async () => {
    return await db.select().from(monitors)
}

export const getMonitor_test = async (id) => {
    return (await db.select().from(monitors).where(eq(monitors.id, id)))[0]
}

export const insertChecks_test = async (rows) => {
    return await db.insert(checks).values(rows).returning()
}

export const getOpenIncidents_test = async () => {
    return await db.select().from(incidents).where(isNull(incidents.endedAt))
}

export const getClosedIncidents_test = async () => {
    return await db.select().from(incidents).where(isNotNull(incidents.endedAt))
}

export const insertIncidents_test = async (...vals) => {
    return await db.insert(incidents).values([...vals]).returning()
}
