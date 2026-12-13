import { and, count, desc, eq } from "drizzle-orm"
import { db } from "../db/db.js"
import { checks } from "../db/schema.js"
import { MIN_BAD_CHECKS_TO_OPEN_INCIDENT } from "../../config/worker_config.js"

export const insertChecks = async (rows, tx = db) => {
    if (!rows.length) return []

    rows.sort((a, b) => a.monitorId < b.monitorId ? -1 : 1)

    const db_response = await tx
        .insert(checks)
        .values(rows)
        .returning({
            monitorId: checks.monitorId,
            status: checks.status,
            checkedAt: checks.checkedAt,
        })
    return db_response
}

export const shouldOpenIncident = async (id, tx = db) => {
    const latestBadChecksCte = tx
        .$with('recent_checks')
        .as(tx
            .select({
                monitorId: checks.monitorId,
                status: checks.status,
            })
            .from(checks)
            .where(
                eq(checks.monitorId, id)
            )
            .orderBy(desc(checks.checkedAt))
            .limit(MIN_BAD_CHECKS_TO_OPEN_INCIDENT)
        )

    const [{ badChecks }] = await tx
        .with(latestBadChecksCte)
        .select({
            badChecks: count(),
        })
        .from(latestBadChecksCte)
        .where(eq(latestBadChecksCte.status, 'bad'))

    return badChecks >= MIN_BAD_CHECKS_TO_OPEN_INCIDENT
}
