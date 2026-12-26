import { and, eq, sql } from "drizzle-orm"
import { db } from "../db/db.js"
import { withUserId } from "../db/guc.js"
import { monitors } from "../db/schema.js"

export const claimDueMonitors = async (batch = 5, tx = db) => {
    const db_response = await tx.execute(sql`
        WITH due AS MATERIALIZED(
            SELECT id, next_check_at AS due_at FROM monitors
            WHERE next_check_at <= now()
                AND disabled = false
            ORDER BY next_check_at ASC
            LIMIT ${batch}
            FOR UPDATE SKIP LOCKED
        )
        UPDATE monitors AS m
        SET next_check_at = now() 
            + (interval '1 second' * m.interval_seconds)
            + (interval '1 second' * (random() * 2 - 1) * 0.05 * m.interval_seconds)
        FROM due WHERE due.id = m.id
        RETURNING m.id, m.url, 
            m.timeout_ms AS "timeoutMs", 
            m.strict_success AS "strictSuccess",
            due.due_at AS "dueAt",
            m.open_incident_id AS "openIncidentId"
        `)

    return db_response
}

/**
 * @param {Object} params 
 * @param {string} params.orgId
 */
export const getMonitors = async (params, tx = db) => {
    return await tx
        .select()
        .from(monitors)
        .where(eq(monitors.orgId, params.orgId))
}

/**
 * @param {Object} params 
 * @param {string} params.orgId
 * @param {string} params.monitorId
 */
export const getMonitor = async (params, tx = db) => {
    return await tx
        .select()
        .from(monitors)
        .where(and(
            eq(monitors.orgId, params.orgId),
            eq(monitors.id, params.monitorId),
        ))
}

/**
 * @param {Object} params 
 * @param {string} params.orgId
 * @param {string} params.url
 * @param {boolean} [params.disabled]
 * @param {number} [params.intervalSec]
 * @param {number} [params.timeoutMs]
 * @param {boolean} [params.strictSuccess]
 */
export const insertMonitor = async (params, tx = db) => {
    return await tx
        .insert(monitors)
        .values({
            orgId: params.orgId,
            url: params.url,
            disabled: params.disabled,
            intervalSec: params.intervalSec,
            timeoutMs: params.timeoutMs,
            strictSuccess: params.strictSuccess,
        })
        .returning()
}

/**
 * @param {Object} params 
 * @param {string} params.orgId
 * @param {string} params.monitorId
 */
export const deleteMonitor = async (params, tx = db) => {
    return await tx
        .delete(monitors)
        .where(and(
            eq(monitors.id, params.monitorId),
            eq(monitors.orgId, params.orgId),
        ))
        .returning({
            id: monitors.id,
            orgId: monitors.orgId,
            url: monitors.url,
        })
}

/**
 * @param {Object} params 
 * @param {string} params.orgId
 * @param {string} params.monitorId
 * @param {string} [params.url]
 * @param {number} [params.intervalSec]
 * @param {number} [params.timeoutMs]
 * @param {boolean} [params.disabled]
 * @param {boolean} [params.strictSuccess]
 */
export const patchMonitor = async (params, tx = db) => {
    return await tx.update(monitors)
        .set({
            url: params.url,
            intervalSec: params.intervalSec,
            timeoutMs: params.timeoutMs,
            disabled: params.disabled,
            strictSuccess: params.strictSuccess,
        })
        .where(and(
            eq(monitors.orgId, params.orgId),
            eq(monitors.id, params.monitorId),
        ))
        .returning()
}
