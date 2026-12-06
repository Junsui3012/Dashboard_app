import { db } from "../db/db.js"
import { checks } from "../db/schema.js"

export const insertChecks = async (rows) => {
    if (!rows.length) return []

    rows.sort((a, b) => a.monitorId < b.monitorId ? -1 : 1)

    const db_response = await db
        .insert(checks)
        .values(rows)
        .returning({
            monitorId: checks.monitorId,
            status: checks.status,
            checkedAt: checks.checkedAt,
        })
    return db_response
}
