import { sql } from "drizzle-orm"
import { db } from "../db/db.js"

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
