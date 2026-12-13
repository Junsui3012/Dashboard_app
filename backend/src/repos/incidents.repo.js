import { and, count, desc, eq, exists, gte, isNull, sql } from "drizzle-orm"
import { db } from "../db/db.js"
import { checks, incidents } from "../db/schema.js"
import { MIN_BAD_CHECKS_TO_OPEN_INCIDENT, MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT } from "../../config/worker_config.js"

export const openIncident = async (row, tx = db) => {
    const recentChecksCte = tx
        .$with('recent_checks')
        .as(tx
            .select({
                monitorId: checks.monitorId,
                status: checks.status,
            })
            .from(checks)
            .where(eq(checks.monitorId, row.monitorId))
            .orderBy(desc(checks.checkedAt))
            .limit(MIN_BAD_CHECKS_TO_OPEN_INCIDENT)
        )

    const incidentCountCte = tx
        .$with('bad_checks_count')
        .as(tx
            .with(recentChecksCte)
            .select({
                monitorId: recentChecksCte.monitorId,
                badChecks: count().as('bad_checks'),
            })
            .from(recentChecksCte)
            .where(eq(recentChecksCte.status, 'bad'))
            .groupBy(recentChecksCte.monitorId)
            .having(gte(count(), MIN_BAD_CHECKS_TO_OPEN_INCIDENT))
        )

    const db_response = await tx
        .with(incidentCountCte)
        .insert(incidents)
        .select(tx
            .select({
                id: sql`gen_random_uuid()`,
                monitorId: incidentCountCte.monitorId,
                startedAt: sql`${row.startedAt.toISOString()}::timestamptz`,
                endedAt: sql`null::timestamptz`,
                errorType: sql`${row.errorType}::error_type_enum`,
                httpStatus: sql`${row.httpStatus ?? null}::smallint`,
                errorMessage: sql`${row.errorMessage ?? null}::text`,
                notes: sql`null::text`
            })
            .from(incidentCountCte)
        )
        .onConflictDoNothing({
            target: incidents.monitorId,
            where: isNull(incidents.endedAt),
        })
        .returning({ id: incidents.id })

    return db_response[0]?.id ?? null
}

export const closeIncident = async (monitor_id, endTime, tx = db) => {
    const latestCheckCte = tx
        .$with('recent_checks')
        .as(tx
            .select({ status: checks.status })
            .from(checks)
            .where(
                eq(checks.monitorId, monitor_id)
            )
            .orderBy(desc(checks.checkedAt))
            .limit(MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT)
        )
    const db_response = await tx
        .with(latestCheckCte)
        .update(incidents)
        .set({ endedAt: endTime })
        .where(and(
            eq(incidents.monitorId, monitor_id),
            isNull(incidents.endedAt),
            eq(
                tx
                    .select({ goodChecks: count().as('good_checks') })
                    .from(latestCheckCte)
                    .where(eq(latestCheckCte.status, `ok`)),
                MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT
            )
        ))
        .returning({ id: incidents.id })

    return db_response[0]?.id ?? null
}
