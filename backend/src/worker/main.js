import { LOOP_INTERVAL_MS } from "../../config/worker_config.js"
import { getChain } from "../../utils/errors.js"
import { cerr, cout } from "../../utils/logger.js"
import { createRunner } from "./tick.js"
import { setTimeout as sleep } from 'timers/promises'

const loopIntervalMs = LOOP_INTERVAL_MS

export const mainLoop = async (signal, runner = createRunner()) => {
    let nextLoop = Date.now()
    let failures = 0

    while (!signal.aborted) {
        try {
            const tickResult = await runner.tick()
            if (tickResult.claimed > 0 || tickResult.flushed > 0) {
                cout("Tick: ", JSON.stringify(tickResult, null, 2))
            }
            failures = 0
        }
        catch (err) {
            failures++
            cerr("Tick failed: ", JSON.stringify(getChain(err), null, 2))
        }

        nextLoop += loopIntervalMs
        let delay = nextLoop - Date.now()
        if (delay < 0) {
            nextLoop = Date.now()
            delay = 0
        }

        if (failures > 0) {
            delay = Math.max(delay, Math.min(1000 * 2 ** (failures - 1), 60_000))
        }

        try {
            await sleep(delay, undefined, { signal })
        }
        catch (err) {
            cerr("Tick loop ended: ", getChain(err))
            if (signal.aborted) break
            throw err
        }
    }
    const drained = await runner.drain()
    cout("Drained pending: ", JSON.stringify(drained, null, 2))
}
