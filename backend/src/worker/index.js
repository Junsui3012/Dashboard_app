import { MAX_WORKERS } from "../../config/worker_config.js"
import { getChain } from "../../utils/errors.js"
import { cerr, cout } from "../../utils/logger.js"
import { mainLoop } from "./main.js"

const workers = MAX_WORKERS
let stopping = false

const controllers = Array.from({ length: workers }, () => new AbortController())

const workerShutdown = (reason) => {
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
}

process.on('SIGINT', () => workerShutdown('SIGINT'))
process.on('SIGTERM', () => workerShutdown('SIGTERM'))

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
