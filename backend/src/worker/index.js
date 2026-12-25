import { MAX_WORKERS } from "../../config/worker_config.js"
import { getChain } from "../../utils/errors.js"
import { cerr, cout } from "../../utils/logger.js"
import { workerDb } from "../db/db.js"
import { mainLoop } from "./main.js"

const workers = MAX_WORKERS
let stopping = false

const controllers = Array.from({ length: workers }, () => new AbortController())

const workerShutdown = async (reason) => {
    if (stopping) {
        cerr("Second signal, force exitting...")
        process.exit(1)
    }

    stopping = true
    cout(`Stopping for: ${reason}`)
    controllers.forEach(val => val.abort())
    setTimeout(() => {
        cerr("Timeout: forcefully exitting")
        process.exit(1)
    }, 15_000).unref()

    try {
        cout('Closing database...')
        await workerDb.$client.end()
    }
    catch (err) {
        cerr('Error closing database: ', JSON.stringify(getChain(err)))
        process.exit(1)
    }
}

process.on('SIGINT', async () => workerShutdown('SIGINT'))
process.on('SIGTERM', async () => workerShutdown('SIGTERM'))

const runWorker = async (signal, id) => {
    try {
        await mainLoop(signal)
    }
    catch (err) {
        cerr(`Worker ${id} crashed: `, JSON.stringify(getChain(err), null, 2))
    }
}

await Promise.allSettled(
    controllers.map((controller, i) =>
        runWorker(controller.signal, i)
    ))
