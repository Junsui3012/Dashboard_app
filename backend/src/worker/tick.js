import { AppError, getChain } from "../../utils/errors.js"
import { cerr } from "../../utils/logger.js"
import { probe } from "../checker/probe.js"
import { insertChecks } from "../repos/checks.repo.js"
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
export const runTick = async () => {
    try {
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

        const insertResult = await insertChecks(rows)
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
    catch (err) {
        cerr("Tick failed: ", JSON.stringify(getChain(err), null, 2))
        return null
    }
}
