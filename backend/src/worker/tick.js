import { MAX_INFLIGHTS } from "../../config/worker_config.js"
import { AppError, getChain } from "../../utils/errors.js"
import { cerr } from "../../utils/logger.js"
import { probe } from "../checker/probe.js"
import { workerDb } from "../db/db.js"
import { insertChecks } from "../repos/checks.repo.js"
import { endIncidents, endIncidentsVerified, getOpenIncidentsFor, startIncidents } from "../repos/incidents.repo.js"
import { claimDueMonitors } from "../repos/monitors.repo.js"

// Probes without the risk of throwing and crashing the entire program.
const safeProbe = async ({ url, timeoutMs = 10_000, strictSuccess = false }) => {
    try {
        return await probe({
            url,
            timeoutMs,
            strictSuccess,
        })
    }
    catch (err) {
        cerr("Probe failed: ", JSON.stringify(getChain(err), null, 2))
        return null
    }
}

/**
 * Gives an object that can actually be stored in the checks table.
 * @returns {typeof import('../db/schema.js').checks.$inferInsert}
 */
const toCheckRow = (monitor, checkObj) => {
    return {
        monitorId: monitor.id,
        checkedAt: checkObj.startedAt,
        status: checkObj.status,
        latency: checkObj.latency,
        errorType: checkObj.errorType ?? null,
        httpStatus: checkObj.httpStatus ?? null,
        errorMessage: checkObj.errorMessage ?? null,
    }
}

// Main function to actually probe and store checks.
/**
 * @deprecated Use `createRunner()` instead.
 */
export const runTick = async () => {
    const start = performance.now()
    const monitors = await claimDueMonitors()

    const settled = await Promise.allSettled(monitors.rows.map(async (monitor) => {
        const result = await safeProbe({
            url: monitor.url,
            timeoutMs: monitor.timeoutMs,
            strictSuccess: monitor.strictSuccess,
        })
        return result ? toCheckRow(monitor, result) : null
    }))

    const rows = settled
        .filter(r => r.status === 'fulfilled' && r.value)
        .map(r => r.value)

    settled.filter(r => r.status === 'rejected')
        .forEach(r => {
            cerr(r.reason)
        })

    let insertResult
    try { insertResult = await insertChecks(rows) }
    catch (err) {
        cerr(`Tick lost ${rows.length} checks.`)
        cerr(JSON.stringify(getChain(err), null, 2))
        throw err
    }

    const timeTaken = performance.now() - start

    return {
        claimed: monitors.rows.length,
        timeTaken,
        fulfilled: settled.reduce((agg, r) => r.status === 'fulfilled' ? agg + 1 : agg, 0),
        rejected: settled.reduce((agg, r) => r.status === 'rejected' ? agg + 1 : agg, 0),
        ok: insertResult.reduce((agg, r) => r.status === 'ok' ? agg + 1 : agg, 0),
        bad: insertResult.reduce((agg, r) => r.status === 'bad' ? agg + 1 : agg, 0),
        inserted: insertResult,
    }
}

// New runner object that dynamically adjusts the batch size to start probing.
// Each probe doesn't stop the execution of the code until the url responds. When it gets it's
// status, it simply pushes it to a buffer that can be put in database on next iteration.
// Flush doesn't wait for the running probes to finish, instead it picks up what has already
// finished and inserts into the database.
// Each tick claims a number of monitors that is within the range of current running probes
// and the maximum. It starts those probes and each tick waits for the completed rows to be inserted.
// A drain function which waits for all existing probes to finish before inserting, useful for
// errors and shutdowns.
export const createRunner = ({ maxInFlights = MAX_INFLIGHTS, probeFn = safeProbe } = {}) => {
    const inFlight = new Set() // Stores in flight probes so that we aren't waiting for the url to respond.
    let buffer = [] // Stores the rows returned by probes.
    let lags = [] // Stores the time difference between the scheduled time and the actual start time.
    let toEndIncidentIds = [] // stores the incident ids.

    // This function takes the monitor to run and starts it, puts it in the in flight tracker
    // and attaches a self removal on completion. This allows us to quickly start the next monitor
    // without waiting for the last one to finish.
    const launchProbe = (monitor) => {
        const task = (async () => {
            const result = await probeFn({
                url: monitor.url,
                timeoutMs: monitor.timeoutMs,
                strictSuccess: monitor.strictSuccess,
            })
            if (!result) return
            const checkRow = toCheckRow(monitor, result)
            buffer.push(checkRow)
            if (monitor.openIncidentId !== null && result.status === 'ok') {
                toEndIncidentIds.push({
                    incidentId: monitor.openIncidentId,
                    checkedAt: checkRow.checkedAt,
                })
            }
            lags.push(result.startedAt.getTime() - (new Date(monitor.dueAt)).getTime())
        })().finally(() => inFlight.delete(task))
        inFlight.add(task)
    }

    // Flushes the current buffered rows into the database or returns error on failure.
    // It doesn't clear the array after getting the rows, instead, it just takes the
    // reference of the old arrays and assigns a new memory location to the global variables.
    // If we cleared, we would empty the rows we were supposed to store since it would be
    // in-place, creating a new copy would be O(n) time but reassigning is O(1) and it
    // doesn't break anything for us so we do it that way.
    const flushBuffer = async () => {
        if (buffer.length === 0) return { count: 0 }
        const rows = buffer; buffer = []
        const upChecks = (rows.filter(r => r.status === 'ok')).map(val => ({
            monitorId: val.monitorId,
            checkedAt: val.checkedAt,
        }))
        const downChecks = (rows.filter(r => r.status === 'bad')).map(val => ({
            monitorId: val.monitorId,
            checkedAt: val.checkedAt,
            errorType: val.errorType,
            httpStatus: val.httpStatus,
            errorMessage: val.errorMessage,
        }))
        const incidentIds = toEndIncidentIds; toEndIncidentIds = []
        const l = lags; lags = []
        let checksInserted
        try {
            checksInserted = await insertChecks(rows, workerDb)
        }
        catch (err) {
            cerr(`Rows insert failed: Lost ${rows.length} checks.`)
            cerr(JSON.stringify(getChain(err), null, 2))
            throw err
        }

        let startedIncidentsFor = [], endedIncidentsFor = []
        try {
            await workerDb.transaction(async (tx) => {
                endedIncidentsFor = await endIncidents(incidentIds, tx)

                const allMonitors = rows.map(v => ({ monitorId: v.monitorId }))
                const activeIncidents = await getOpenIncidentsFor(allMonitors, tx)
                const activeIncidentsSet = new Set(activeIncidents.map(v => v.monitorId))

                const toStartIncidentMonitors = downChecks.filter(v => !activeIncidentsSet.has(v.monitorId))
                const toEndIncidentMonitors = upChecks.filter(v => activeIncidentsSet.has(v.monitorId))
                startedIncidentsFor = await startIncidents(toStartIncidentMonitors, tx)
                endedIncidentsFor.push(...(await endIncidentsVerified(toEndIncidentMonitors, tx)))
            })
        }
        catch (err) {
            cerr(`Incidents update failed: ${toStartIncidentRows.length} starts, ${toEndIncidentRows.length} ends retired on the next check.`)
            cerr(JSON.stringify(getChain(err), null, 2))
        }

        const result = {
            okChecks: (checksInserted.filter(row => row.status === 'ok')).length,
            badChecks: (checksInserted.filter(row => row.status === 'bad')).length,
            startedIncidents: startedIncidentsFor.length,
            endedIncidents: endedIncidentsFor.length,
            details: {
                checksInserted,
                startedIncidentsFor,
                endedIncidentsFor,
            }
        }
        let avg = 0, max = 0
        for (const lag of l) {
            avg += lag
            max = lag > max ? lag : max
        }
        avg = Math.round(avg / l.length)
        return {
            count: rows.length,
            result,
            avgLagMs: avg,
            maxLagMs: max,
        }
    }

    // Performs a single batch insertion of probes when called and flushes all
    // results produced by previously completed probes.
    const tick = async () => {
        const tickStart = performance.now()
        const requested = maxInFlights - inFlight.size
        let claimed = 0
        if (requested > 0) {
            const { rows, rowCount } = await claimDueMonitors(requested)
            rows.forEach(launchProbe)
            claimed = rowCount
        }
        const flushResult = await flushBuffer()
        const timeTakenMs = Math.round(performance.now() - tickStart)
        return {
            requested,
            timeTakenMs,
            claimed,
            flushed: flushResult.count,
            details: flushResult.result,
            avgLagMs: flushResult.avgLagMs ?? undefined,
            maxLagMs: flushResult.maxLagMs ?? undefined,
        }
    }

    // Waits for all existing processes to finish and flushes the results.
    const drain = async () => {
        const drainStart = performance.now()
        await Promise.allSettled([...inFlight])
        const flushResult = await flushBuffer()
        const timeTakenMs = Math.round(performance.now() - drainStart)
        return {
            timeTakenMs,
            flushed: flushResult.count,
            details: flushResult.result,
            avgLagMs: flushResult.avgLagMs ?? undefined,
            maxLagMs: flushResult.maxLagMs ?? undefined,
        }
    }

    // Only these two functions need to be used outside of the runner.
    return { tick, drain }
}
