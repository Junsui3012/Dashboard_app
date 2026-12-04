import { getChain } from "../../utils/errors.js"
import { cerr, cout } from "../../utils/logger.js"
import { runTick } from "./tick.js"
import { setTimeout as sleep } from 'timers/promises'

const loopIntervalMs = 30_000
export const loopStopController = new AbortController()

export const mainLoop = async (signal) => {
    let nextLoop = Date.now()
    let failures = 0

    while (!signal.aborted) {
        try {
            const tickResult = await runTick()
            cout("Loop cycle complete: ", JSON.stringify(tickResult, null, 2))
            failures = 0
        }
        catch (err) {
            failures++
            cerr("Loop cycle failed: ", getChain(err))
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
            cerr("Loop finished: ", getChain(err))
            throw err
        }
    }
}

await mainLoop(loopStopController.signal)