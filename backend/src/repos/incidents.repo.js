import { and, count, desc, eq, exists, gte, isNotNull, isNull, sql } from "drizzle-orm"
import { db } from "../db/db.js"
import { checks, incidents, monitors } from "../db/schema.js"
import { MIN_BAD_CHECKS_TO_OPEN_INCIDENT, MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT } from "../../config/worker_config.js"

/**
 * @deprecated Use `startIncidets` for multiple row inserts at once.
 */
export const startIncident = async (row, tx = db) => {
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

export const startIncidents = async (candidates, tx = db) => {
    if (!candidates.length) return []

    const candidatesCte = tx
        .$with("candidates")
        .as(tx
            .select({
                monitorId: sql`x."monitorId"`.as("monitor_id"),
                checkedAt: sql`x."checkedAt"`.as("checked_at"),
                errorType: sql`x."errorType"`.as("error_type"),
                httpStatus: sql`x."httpStatus"`.as("http_status"),
                errorMessage: sql`x."errorMessage"`.as("error_message"),
            })
            .from(sql`
                jsonb_to_recordset(${JSON.stringify(candidates)}::jsonb)
                AS x(
                    "monitorId" uuid,
                    "checkedAt" timestamptz,
                    "errorType" error_type_enum,
                    "httpStatus" smallint,
                    "errorMessage" text
                )
            `)
        )

    const getLatestChecksSubQ = tx
        .select({ status: checks.status })
        .from(checks)
        .where(eq(checks.monitorId, sql`"candidates"."monitor_id"`))
        .orderBy(desc(checks.checkedAt))
        .limit(MIN_BAD_CHECKS_TO_OPEN_INCIDENT)
        .as("latest_checks")
    const getBadCheckSubQ = tx
        .select({ badChecks: count().as("bad_checks") })
        .from(getLatestChecksSubQ)
        .where(eq(getLatestChecksSubQ.status, 'bad'))

    const qualifiedCte = tx
        .$with("qualified")
        .as(
            tx
                .select()
                .from(candidatesCte)
                .where(sql`(${getBadCheckSubQ}) = ${MIN_BAD_CHECKS_TO_OPEN_INCIDENT}`)
        )

    const incidentsInsertCte = tx
        .$with("incidents_insert")
        .as(
            tx
                .insert(incidents)
                .select(tx
                    .select({
                        id: sql`gen_random_uuid()`,
                        monitorId: qualifiedCte.monitorId,
                        startedAt: qualifiedCte.checkedAt, // incident starts at the 3rd bad check, not the 1st
                        endedAt: sql`null::timestamptz`,
                        errorType: qualifiedCte.errorType,
                        httpStatus: qualifiedCte.httpStatus,
                        errorMessage: qualifiedCte.errorMessage,
                        notes: sql`null::text`
                    })
                    .from(qualifiedCte)
                )
                .onConflictDoNothing({
                    target: incidents.monitorId,
                    where: isNull(incidents.endedAt),
                })
                .returning({
                    id: incidents.id,
                    monitorId: incidents.monitorId,
                })
        )

    const db_response = await tx
        .with(candidatesCte, qualifiedCte, incidentsInsertCte)
        .update(monitors)
        .set({
            openIncidentId: incidentsInsertCte.id,
        })
        .from(incidentsInsertCte)
        .where(eq(monitors.id, incidentsInsertCte.monitorId))
        .returning({
            id: monitors.id,
        })

    return db_response
}

/**
 * @deprecated Use `endIncidents` for multiple updates at once.
 */
export const endIncident = async (monitor_id, endTime, tx = db) => {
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

export const endIncidents = async (candidates, tx = db) => {
    if (!candidates.length) return []

    const candidatesCte = tx
        .$with('candidates')
        .as(tx
            .select({
                incidentId: sql`x."incidentId"`.as('incident_id'),
                checkedAt: sql`x."checkedAt"`.as('checked_at'),
            })
            .from(sql`
                jsonb_to_recordset(${JSON.stringify(candidates)}::jsonb)
                AS x(
                    "incidentId" uuid,
                    "checkedAt" timestamptz
                )
            `)
        )

    const incidentsUpdateCte = tx
        .$with('ended')
        .as(tx
            .update(incidents)
            .set({
                endedAt: sql`${candidatesCte.checkedAt}::timestamptz`,
            })
            .from(candidatesCte)
            .where(and(
                eq(incidents.id, candidatesCte.incidentId),
                isNull(incidents.endedAt),
            ))
            .returning({
                monitorId: incidents.monitorId,
            })
        )

    const db_response = await tx
        .with(candidatesCte, incidentsUpdateCte)
        .update(monitors)
        .set({
            openIncidentId: sql`null::uuid`,
        })
        .from(incidentsUpdateCte)
        .where(eq(incidentsUpdateCte.monitorId, monitors.id))
        .returning({
            id: monitors.id,
        })

    return db_response
}

export const endIncidentsVerified = async (candidates, tx = db) => {
    if (!candidates.length) return []

    const candidatesCte = tx
        .$with('candidates')
        .as(tx
            .select({
                monitorId: sql`x."monitorId"`.as('monitor_id'),
                checkedAt: sql`x."checkedAt"`.as('checked_at'),
            })
            .from(sql`
                jsonb_to_recordset(${JSON.stringify(candidates)}::jsonb)
                AS x(
                    "monitorId" uuid,
                    "checkedAt" timestamptz
                )
            `)
        )

    const latestChecksSubQ = tx
        .select({
            status: checks.status,
        })
        .from(checks)
        .where(sql`${checks.monitorId} = "candidates"."monitor_id"`)
        .orderBy(desc(checks.checkedAt))
        .limit(MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT)
        .as("latest_checks")
    const goodCheckCountSubQ = tx
        .select({
            goodChecks: count().as("good_checks"),
        })
        .from(latestChecksSubQ)
        .where(eq(latestChecksSubQ.status, 'ok'))

    const filteringCte = tx
        .$with('filtered')
        .as(tx
            .select({
                monitorId: candidatesCte.monitorId,
                checkedAt: candidatesCte.checkedAt,
            })
            .from(candidatesCte)
            .where(sql`${goodCheckCountSubQ} = ${MIN_GOOD_CHECKS_TO_CLOSE_INCIDENT}`)
        )

    const closeIncidentCte = tx
        .$with('closed')
        .as(tx
            .update(incidents)
            .set({
                endedAt: sql`${filteringCte.checkedAt}::timestamptz`,
            })
            .from(filteringCte)
            .where(and(
                sql`"filtered"."monitor_id" = ${incidents.monitorId}`,
                isNull(incidents.endedAt),
            ))
            .returning({
                id: incidents.id,
                monitorId: incidents.monitorId,
            })
        )

    const db_response = await tx
        .with(candidatesCte, filteringCte, closeIncidentCte)
        .update(monitors)
        .set({
            openIncidentId: sql`null::uuid`,
        })
        .from(closeIncidentCte)
        .where(eq(monitors.id, closeIncidentCte.monitorId))
        .returning({
            id: monitors.id,
        })

    return db_response
}

export const getOpenIncidents = async (tx = db) => {
    const db_response = await tx
        .select({
            monitorId: incidents.monitorId
        })
        .from(incidents)
        .where(isNull(incidents.endedAt))

    return db_response
}

export const getOpenIncidentsFor = async (candidates, tx = db) => {
    if (!candidates.length) return []

    // converts the candidates json into a table
    const candidatesCte = tx
        .$with('candidates')
        .as(tx
            .select({
                monitorId: sql`x."monitorId"`.as('monitor_id'),
            })
            .from(sql`
                jsonb_to_recordset(${JSON.stringify(candidates)}::jsonb)
                AS x (
                    "monitorId" uuid
                )
            `)
        )

    // maps the monitor's actual state, to the incident id if open, null if not open
    // (returns null for the left-join when ended_at is not null)
    const actualCte = tx
        .$with('actual')
        .as(tx
            .select({
                monitorId: sql`"candidates"."monitor_id"`.as('monitor_id'),
                incidentId: incidents.id,
            })
            .from(candidatesCte)
            .leftJoin(incidents, and(
                sql`"candidates"."monitor_id" = "incidents"."monitor_id"`,
                isNull(incidents.endedAt),
            ))
        )

    // repairs the monitors table, only where there's a discrepency, saving useless writes
    const repairCte = tx
        .$with('repair')
        .as(tx
            .update(monitors)
            .set({
                openIncidentId: actualCte.incidentId,
            })
            .from(actualCte)
            .where(and(
                sql`"monitors"."id" = "actual"."monitor_id"`,
                sql`"monitors"."open_incident_id" IS DISTINCT FROM "actual"."id"`
            ))
        )

    // gets only the monitors which have a currently open incident
    const db_response = await tx
        .with(candidatesCte, actualCte, repairCte)
        .select({
            monitorId: sql`"actual"."monitor_id"`.as('monitor_id'),
        })
        .from(actualCte)
        .where(isNotNull(actualCte.incidentId))

    return db_response
}
