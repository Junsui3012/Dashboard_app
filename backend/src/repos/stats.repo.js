import { and, desc, eq, gte, isNotNull, isNull, lt, or, sql } from "drizzle-orm"
import { db } from "../db/db.js"
import { checks, incidents, monitors } from "../db/schema.js"
import { AppError } from "../../utils/errors.js"

const getScopedChecksCte = (lowerLimit, upperLimit, monitorId, tx = db) => tx
    .$with('scoped_checks')
    .as(tx
        .select()
        .from(checks)
        .where(and(
            eq(checks.monitorId, monitorId),
            gte(checks.checkedAt, lowerLimit),
            lt(checks.checkedAt, upperLimit),
        ))
        .orderBy(desc(checks.checkedAt))
    )

const getMonitorMetadataCte = (monitorId, orgId, tx = db) => tx
    .$with('monitor_meta')
    .as(tx
        .select({
            id: monitors.id,
            orgId: monitors.orgId,
            url: monitors.url,
            intervalSec: monitors.intervalSec,
            timeoutMs: monitors.timeoutMs,
            strictSuccess: monitors.strictSuccess,
            openIncidentId: monitors.openIncidentId,
            disabled: monitors.disabled,
        })
        .from(monitors)
        .where(and(
            eq(monitors.id, monitorId),
            eq(monitors.orgId, orgId),
        ))
    )

/**
 * @param {Object} params
 * @param {number} params.periodSeconds
 * @param {number} [params.before=0]
 * @param {string} params.monitorId
 * @param {string} params.orgId
 */
export const getStats = async (params, tx = db) => {
    const { before = 0, periodSeconds, monitorId, orgId } = params
    const upperLimit = sql`NOW() - ${before} * INTERVAL '1 second'`
    const lowerLimit = sql`${upperLimit} - ${periodSeconds} * INTERVAL '1 second'`

    const scopedChecksCte = getScopedChecksCte(lowerLimit, upperLimit, params.monitorId, tx)

    const statsCte = tx
        .$with('stats')
        .as(tx
            .select({
                percentiles: sql`percentile_cont(ARRAY[0.5, 0.95, 0.99]) WITHIN GROUP (ORDER BY ${scopedChecksCte.latency})`.as('percentiles'),
                totalCount: sql`COUNT(*)::int`.as('total_count'),
                okCount: sql`COUNT(*) FILTER (WHERE ${scopedChecksCte.status} = 'ok')::int`.as('ok_count'),
                badCount: sql`COUNT(*) FILTER (WHERE ${scopedChecksCte.status} = 'bad')::int`.as('bad_count'),
                uptime: sql`(COUNT(*) FILTER (WHERE ${scopedChecksCte.status} = 'ok')::numeric / nullif(COUNT(*), 0)) * 100::float`.as('uptime_percentage'),
            })
            .from(scopedChecksCte)
        )

    const latestCheckCte = tx
        .$with('latest_check')
        .as(tx
            .select()
            .from(checks)
            .where(eq(checks.monitorId, monitorId))
            .orderBy(desc(checks.checkedAt))
            .limit(1)
        )

    const lastIncidentCte = tx
        .$with('last_incident')
        .as(tx
            .select()
            .from(incidents)
            .where(and(
                eq(incidents.monitorId, monitorId),
                lt(incidents.startedAt, sql`${upperLimit}`),
                or(
                    isNull(incidents.endedAt),
                    gte(incidents.endedAt, lowerLimit),
                )
            ))
            .orderBy(desc(isNull(incidents.endedAt)), desc(incidents.startedAt))
            .limit(1)
        )

    const monitorMetaCte = getMonitorMetadataCte(monitorId, orgId, tx)

    const db_response = await tx
        .with(scopedChecksCte, statsCte, latestCheckCte, lastIncidentCte, monitorMetaCte)
        .select({
            monitor: {
                id: monitorMetaCte.id,
                url: monitorMetaCte.url,
                timeoutMs: monitorMetaCte.timeoutMs,
                strictSuccess: monitorMetaCte.strictSuccess,
                disabled: monitorMetaCte.disabled,
                organizationId: monitorMetaCte.orgId,
                intervalSeconds: monitorMetaCte.intervalSec,
                openIncidentId: monitorMetaCte.openIncidentId,
            },
            p50: sql`${statsCte.percentiles}[1]`.mapWith(v => Math.round(Number(v))),
            p95: sql`${statsCte.percentiles}[2]`.mapWith(v => Math.round(Number(v))),
            p99: sql`${statsCte.percentiles}[3]`.mapWith(v => Math.round(Number(v))),
            totalCount: statsCte.totalCount,
            okCount: statsCte.okCount,
            badCount: statsCte.badCount,
            uptime: statsCte.uptime,
            lastCheck: {
                monitorId: latestCheckCte.monitorId,
                status: latestCheckCte.status,
                checkedAt: latestCheckCte.checkedAt,
                errorType: latestCheckCte.errorType,
                errorMessage: latestCheckCte.errorMessage,
                latencyMs: latestCheckCte.latency,
                httpStatus: latestCheckCte.httpStatus,
            },
            lastIncident: {
                id: lastIncidentCte.id,
                monitorId: lastIncidentCte.monitorId,
                startedAt: lastIncidentCte.startedAt,
                endedAt: lastIncidentCte.endedAt,
                errorType: lastIncidentCte.errorType,
                httpStatus: lastIncidentCte.httpStatus,
                errorMessage: lastIncidentCte.errorMessage,
                notes: lastIncidentCte.notes,
            },
            hasOpenIncident: sql`${lastIncidentCte.id} IS NOT NULL AND ${lastIncidentCte.endedAt} IS NULL`,
        })
        .from(monitorMetaCte)
        .crossJoin(statsCte)
        .leftJoin(latestCheckCte, sql`TRUE`)
        .leftJoin(lastIncidentCte, sql`TRUE`)

    if (!db_response[0]) return null

    return db_response[0]
}

/**
 * Will reject any input that doesn't divide the specified interval evenly
 * @param {Object} params
 * @param {number} params.bucketSizeSeconds
 * @param {number} params.periodSeconds
 * @param {number} [params.before=0]
 * @param {string} params.monitorId
 * @param {string} params.orgId
 */
export const getSeries = async (params, tx = db) => {
    const { bucketSizeSeconds, before = 0, monitorId, orgId, periodSeconds } = params
    const buckets = periodSeconds / bucketSizeSeconds
    if (buckets !== (buckets | 0)) return new AppError("Invalid bucket size given, try with a value that evenly divides the interval.", { status: 400, code: 'INVALID_INPUT' })
    const upperLimit = sql`NOW() - ${before} * INTERVAL '1 second'`
    const lowerLimit = sql`${upperLimit} - ${periodSeconds} * INTERVAL '1 second'`

    const bucketsCte = tx
        .$with('buckets')
        .as(tx
            .select({
                bucketEnd: sql`g.day`.mapWith(v => v instanceof Date ? v : new Date(String(v))).as('bucket_end'),
                bucketStart: sql`LAG(g.day) OVER (ORDER BY g.day)`.mapWith(v => v instanceof Date ? v : new Date(String(v))).as('bucket_start'),
            })
            .from(sql`
                generate_series(
                    ${lowerLimit},
                    ${upperLimit},
                    ${bucketSizeSeconds} * INTERVAL '1 second'
                ) AS g(day)
            `)
            .offset(1)
        )

    const scopedChecksCte = getScopedChecksCte(
        lowerLimit,
        upperLimit,
        monitorId, tx
    )

    const seriesDataCte = tx
        .$with('bucket_stats')
        .as(tx
            .select({
                bucketStart: sql`${bucketsCte.bucketStart}`.as('bucketStart'),
                p50: sql`ROUND(percentile_cont(0.50) WITHIN GROUP (ORDER BY ${scopedChecksCte.latency}))::int`.mapWith(v => Number(v)).as('p50'),
                p95: sql`ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY ${scopedChecksCte.latency}))::int`.mapWith(v => Number(v)).as('p95'),
                p99: sql`ROUND(percentile_cont(0.99) WITHIN GROUP (ORDER BY ${scopedChecksCte.latency}))::int`.mapWith(v => Number(v)).as('p99'),
                totalCount: sql`COUNT(${scopedChecksCte.checkedAt})::int`.as('totalCount'),
                okCount: sql`COUNT(*) FILTER (WHERE ${scopedChecksCte.status} = 'ok')::int`.as('okCount'),
                badCount: sql`COUNT(*) FILTER (WHERE ${scopedChecksCte.status} = 'bad')::int`.as('badCount'),
                uptime: sql`ROUND(((COUNT(*) FILTER (WHERE ${scopedChecksCte.status} = 'ok')::numeric / nullif(COUNT(*), 0)) * 100)::numeric, 2)::float8`.as('uptime'),
            })
            .from(bucketsCte)
            .leftJoin(scopedChecksCte, and(
                gte(scopedChecksCte.checkedAt, bucketsCte.bucketStart),
                lt(scopedChecksCte.checkedAt, bucketsCte.bucketEnd),
            ))
            .groupBy(bucketsCte.bucketStart)
        )

    const monitorMetaCte = getMonitorMetadataCte(monitorId, orgId, tx)

    const db_response = await tx
        .with(bucketsCte, scopedChecksCte, seriesDataCte, monitorMetaCte)
        .select({
            monitor: {
                id: monitorMetaCte.id,
                url: monitorMetaCte.url,
                timeoutMs: monitorMetaCte.timeoutMs,
                strictSuccess: monitorMetaCte.strictSuccess,
                disabled: monitorMetaCte.disabled,
                organizationId: monitorMetaCte.orgId,
                intervalSeconds: monitorMetaCte.intervalSec,
                openIncidentId: monitorMetaCte.openIncidentId,
            },
            series: sql`to_jsonb(${seriesDataCte}.*)`,
        })
        .from(monitorMetaCte)
        .crossJoin(seriesDataCte)
        .orderBy(seriesDataCte.bucketStart)

    if (db_response.length === 0) return null

    return {
        monitor: db_response[0].monitor,
        series: db_response.map(({ series }) => ({
            ...series,
            bucketStart: new Date(series.bucketStart)
        }))
    }
}

/**
 * @param {Object} params
 * @param {number} params.periodSeconds
 * @param {number} [params.before=0]
 * @param {string} params.monitorId
 * @param {string} params.orgId
 */
export const getIncidentStats = async (params, tx = db) => {
    const { periodSeconds, before = 0, monitorId, orgId } = params

    const upperLimit = sql`NOW() - ${before} * INTERVAL '1 second'`
    const lowerLimit = sql`${upperLimit} - ${periodSeconds} * INTERVAL '1 second'`

    const scopedIncidentsCte = tx
        .$with('scoped_incidents')
        .as(tx
            .select()
            .from(incidents)
            .where(and(
                eq(incidents.monitorId, monitorId),
                lt(incidents.startedAt, upperLimit),
                and(
                    isNotNull(incidents.endedAt),
                    gte(incidents.endedAt, lowerLimit),
                )
            ))
            .orderBy(desc(isNull(incidents.endedAt)), desc(incidents.startedAt))
        )

    const openIncidentCte = tx
        .$with('open_incident')
        .as(tx
            .select()
            .from(incidents)
            .where(and(
                eq(incidents.monitorId, monitorId),
                isNull(incidents.endedAt)
            ))
        )

    const monitorMetaCte = getMonitorMetadataCte(monitorId, orgId, tx)

    const db_response = await tx
        .with(scopedIncidentsCte, openIncidentCte, monitorMetaCte)
        .select({
            monitor: {
                id: monitorMetaCte.id,
                url: monitorMetaCte.url,
                timeoutMs: monitorMetaCte.timeoutMs,
                strictSuccess: monitorMetaCte.strictSuccess,
                disabled: monitorMetaCte.disabled,
                organizationId: monitorMetaCte.orgId,
                intervalSeconds: monitorMetaCte.intervalSec,
                openIncidentId: monitorMetaCte.openIncidentId,
            },
            incident: {
                id: scopedIncidentsCte.id,
                startedAt: scopedIncidentsCte.startedAt,
                endedAt: scopedIncidentsCte.endedAt,
                errorType: scopedIncidentsCte.errorType,
                httpStatus: scopedIncidentsCte.httpStatus,
                errorMessage: scopedIncidentsCte.errorMessage,
                notes: scopedIncidentsCte.notes,
            },
            openIncident: {
                id: openIncidentCte.id,
                startedAt: openIncidentCte.startedAt,
                errorType: openIncidentCte.errorType,
                httpStatus: openIncidentCte.httpStatus,
                errorMessage: openIncidentCte.errorMessage,
                notes: openIncidentCte.notes,
            },
        })
        .from(monitorMetaCte)
        .leftJoin(scopedIncidentsCte, eq(monitorMetaCte.id, scopedIncidentsCte.monitorId))
        .leftJoin(openIncidentCte, eq(monitorMetaCte.id, openIncidentCte.monitorId))
        .orderBy(scopedIncidentsCte.startedAt)

    if (db_response.length === 0) return null

    return {
        monitor: db_response[0].monitor,
        incidents: db_response[0].incident === null
            ? null
            : db_response.map(({ incident }) => ({
                ...incident,
                startedAt: new Date(incident.startedAt),
                endedAt: incident.endedAt === null ? null : new Date(incident.endedAt)
            })),
        openIncident: db_response[0].openIncident,
    }
}
