import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test"
import assert from "node:assert"
import { mainLoop } from "../src/worker/main.js"
import { db } from "../src/db/db.js"
import { alignChecksNow_test, arbitrary_org_id, clearTable_test, getChecks_test, getClosedIncidents_test, getOpenIncidents_test, insertChecks_test, insertMonitors_test, truncateTable_test, truncateTables_test } from "../utils/test_utils.js"
import { initial_seeding, monitors_seeding } from "../src/db/seed.js"
import { createRunner } from "../src/worker/tick.js"
import { setTimeout as sleep } from "node:timers/promises"

const toJSON = (obj) => JSON.stringify(obj, null, 2)
let probeRes = () => ({
    status: 'ok',
    latency: 5,
    startedAt: new Date(),
    httpStatus: 200,
})
let createLock = () => {
    let unlock
    const gate = new Promise(r => (unlock = r))
    return { unlock, gate }
}

let inserted
before(async () => {
    await truncateTables_test()
    await initial_seeding()
    inserted = await insertMonitors_test({
        orgId: arbitrary_org_id,
        url: 'https://slowgoogle.com',
    }, {
        orgId: process.env.ORG_ID,
        url: 'https://reddit.com',
    })
})

const curTime = new Date()
const times = {
    t1: new Date(curTime.getTime() + 1 * 60_000),
    t2: new Date(curTime.getTime() + 2 * 60_000),
    t3: new Date(curTime.getTime() + 3 * 60_000),
    t4: new Date(curTime.getTime() + 4 * 60_000),
    t5: new Date(curTime.getTime() + 5 * 60_000),
    t6: new Date(curTime.getTime() + 6 * 60_000),
    t7: new Date(curTime.getTime() + 7 * 60_000),
    t8: new Date(curTime.getTime() + 8 * 60_000),
    t9: new Date(curTime.getTime() + 9 * 60_000),
    t10: new Date(curTime.getTime() + 10 * 60_000),
    t11: new Date(curTime.getTime() + 11 * 60_000),
}
const createCheck = async (state, i) => {
    if (state === 'O') return {
        status: 'ok',
        latency: 10,
        startedAt: times[`t${i}`],
        httpStatus: 200,
    }
    return {
        status: 'bad',
        latency: 10,
        startedAt: times[`t${i}`],
        errorType: 'other',
        errorMessage: 'placeholder',
    }
}

beforeEach(async () => {
    await truncateTable_test('checks')
    await alignChecksNow_test()
})

describe("Every monitor", async () => {
    const runner = createRunner({ probeFn: async () => probeRes() })

    it("produces exactly one row on being claimed", async (t) => {
        const tickRes = await runner.tick()
        const drainRes = await runner.drain()

        t.diagnostic(toJSON(tickRes))
        t.diagnostic(toJSON(drainRes))
        assert.strictEqual(tickRes.claimed, inserted.length)
        assert.strictEqual((await getChecks_test()).length, inserted.length)
        assert.strictEqual((await getChecks_test()).length, drainRes.flushed)
    })

    it("cannot be claimed twice", async (t) => {
        const tickRes1 = await runner.tick()
        const tickRes2 = await runner.tick()
        await runner.drain()

        t.diagnostic(toJSON(tickRes1))
        t.diagnostic(toJSON(tickRes2))
        assert.strictEqual(tickRes1.claimed, inserted.length)
        assert.strictEqual(tickRes2.claimed, 0)
    })
})

describe("A monitor process", () => {

    it("never claims more than free slots", async (t) => {
        const { gate, unlock } = createLock()
        const runner = createRunner({ maxInFlights: 1, probeFn: async () => { await gate; return probeRes() } })
        const tickRes1 = await runner.tick()
        const tickRes2 = await runner.tick()

        t.diagnostic(toJSON(tickRes1))
        t.diagnostic(toJSON(tickRes2))
        assert.strictEqual(tickRes1.claimed, 1)
        assert.strictEqual(tickRes1.requested, 1)
        assert.strictEqual(tickRes2.claimed, 0)
        assert.strictEqual(tickRes2.requested, 0)

        unlock()
        await runner.drain()
        assert.strictEqual((await getChecks_test()).length, 1)
    })

    it("writes fast checks while slow checks are still running", async (t) => {
        const { gate, unlock } = createLock()
        const probeFn = async ({ url }) => {
            if (url.includes('slow')) await gate
            return probeRes()
        }
        const runner = createRunner({ probeFn: probeFn })
        const tickRes1 = await runner.tick()
        const tickRes2 = await runner.tick()

        t.diagnostic(toJSON(tickRes1))
        t.diagnostic(toJSON(tickRes2))
        assert.strictEqual(tickRes1.claimed, 2)
        assert.strictEqual(tickRes2.flushed, 1)
        assert.strictEqual((await getChecks_test()).length, 1)

        unlock()
        const drainRes = await runner.drain()
        t.diagnostic(toJSON(drainRes))
        assert.strictEqual(drainRes.flushed, 1)
        assert.strictEqual((await getChecks_test()).length, inserted.length)
    })

    it("logs the failed insert", async (t) => {
        const { gate, unlock } = createLock()
        const probeFn = async () => {
            await truncateTable_test('monitors')
            return probeRes()
        }
        const runner = createRunner({ probeFn: probeFn })
        await runner.tick()
        await assert.rejects(runner.drain(), (err) => {
            t.diagnostic(`error: ${err.message}`)
            return true
        })
    })
})

describe("Incident behaviour", () => {
    let probeFn
    const runner = createRunner({ probeFn: async ({ url }) => await probeFn(url) })

    before(async () => {
        await truncateTable_test('monitors')
        inserted = await insertMonitors_test({
            orgId: arbitrary_org_id,
            url: 'https://slowgoogle.com',
        })
    })

    afterEach(async () => {
        await clearTable_test('incidents')
        await truncateTable_test('checks')
    })

    const sequences = new Map([
        [['O', 'O', 'O', 'O', 'O'], { op: 0, cl: 0 }],
        [['B', 'B'], { op: 0, cl: 0 }],
        [['B', 'B', 'B', 'B', 'B'], { op: 1, cl: 0 }],
        [['B', 'B', 'O', 'B', 'B'], { op: 0, cl: 0 }],
        [['O', 'O', 'B', 'B', 'B'], { op: 1, cl: 0 }],
        [['B', 'B', 'B', 'B', 'O', 'O'], { op: 0, cl: 1 }],
        [['B', 'B', 'B', 'O', 'B', 'B', 'B'], { op: 1, cl: 1 }],
        [['B', 'B', 'B', 'B', 'B', 'B', 'B'], { op: 1, cl: 0 }],
        [['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'B', 'B', 'B'], { op: 1, cl: 2 }],
    ])

    const runSequence = async (seq, startTimes, endTimes) => {
        const n = Object.values(seq)[0].length
        for (let i = 0; i < n; i++) {
            await alignChecksNow_test()
            probeFn = async (url) => {
                return createCheck(seq[url][i], i)
            }
            await runner.tick()
            const res = await runner.drain()
            if (res.details?.startedIncidents) {
                startTimes.push(times[`t${i}`].toISOString())
            }
            if (res.details?.endedIncidents) {
                endTimes.push(times[`t${i}`].toISOString())
            }
        }
    }

    for (const [seq, expected] of sequences) {
        it(`when checks are in order of ${seq} make ${expected.op} open incidents and ${expected.cl} closed incidents.`, async (t) => {
            const startTimes = []
            const endTimes = []
            await runSequence({
                "https://slowgoogle.com": seq,
            }, startTimes, endTimes)
            const openIncidents = await getOpenIncidents_test()
            const closedIncidents = await getClosedIncidents_test()

            t.diagnostic(`open: ${toJSON(openIncidents)}`)
            t.diagnostic(`closed: ${toJSON(closedIncidents)}`)
            t.diagnostic(`open times: ${startTimes}`)
            t.diagnostic(`close times: ${endTimes}`)

            assert.strictEqual(openIncidents.length, expected.op)
            assert.strictEqual(closedIncidents.length, expected.cl)
            if (openIncidents.length) {
                openIncidents.forEach(val => {
                    assert.ok(startTimes.includes(val.startedAt.toISOString()), `${val.startedAt.toISOString()} not present`)
                })
            }
            if (closedIncidents.length) {
                closedIncidents.forEach(val => {
                    assert.ok(endTimes.includes(val.endedAt.toISOString()), `${val.endedAt.toISOString()} not present`)
                })
            }
        })
    }

    describe("if two independent monitors open their own incidents", () => {
        before(async () => {
            await truncateTable_test('monitors')
            inserted = await insertMonitors_test({
                orgId: arbitrary_org_id,
                url: 'https://slowgoogle.com',
            }, {
                orgId: arbitrary_org_id,
                url: 'https://reddit.com',
            })
        })

        const sequences = new Map([
            [[['O', 'O', 'O', 'O', 'O'], ['O', 'O', 'O', 'O', 'O']], [{ op: 0, cl: 0 }, { op: 0, cl: 0 }]],
            [[['B', 'B', 'O'], ['O', 'B', 'B']], [{ op: 0, cl: 0 }, { op: 0, cl: 0 }]],
            [[['B', 'B', 'O', 'B'], ['B', 'B', 'B', 'O']], [{ op: 0, cl: 0 }, { op: 0, cl: 1 }]],
            [[['B', 'B', 'O'], ['B', 'B', 'B']], [{ op: 0, cl: 0 }, { op: 1, cl: 0 }]],
            [[['B', 'B', 'O', 'B', 'B', 'O', 'O'], ['B', 'B', 'B', 'O', 'B', 'B', 'B']], [{ op: 0, cl: 0 }, { op: 1, cl: 1 }]],
            [[['B', 'B', 'B', 'O', 'B'], ['O', 'B', 'B', 'B', 'O']], [{ op: 0, cl: 1 }, { op: 0, cl: 1 }]],
            [[['B', 'B', 'B', 'O'], ['B', 'B', 'B', 'B']], [{ op: 0, cl: 1 }, { op: 1, cl: 0 }]],
            [[['B', 'B', 'B', 'O', 'O', 'B', 'B'], ['B', 'B', 'B', 'O', 'B', 'B', 'B']], [{ op: 0, cl: 1 }, { op: 1, cl: 1 }]],
            [[['B', 'B', 'B', 'B'], ['O', 'B', 'B', 'B']], [{ op: 1, cl: 0 }, { op: 1, cl: 0 }]],
            [[['O', 'O', 'O', 'B', 'B', 'B', 'B'], ['B', 'B', 'B', 'O', 'B', 'B', 'B']], [{ op: 1, cl: 0 }, { op: 1, cl: 1 }]],
            [[['B', 'B', 'B', 'B', 'O', 'B', 'B', 'B', 'B'], ['B', 'B', 'B', 'O', 'B', 'B', 'B', 'B', 'B']], [{ op: 1, cl: 1 }, { op: 1, cl: 1 }]],
            [[['B', 'B', 'B', 'B', 'B', 'B', 'B'], ['B', 'B', 'B', 'B', 'B', 'B', 'B']], [{ op: 1, cl: 0 }, { op: 1, cl: 0 }]],
            [[['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'O'], ['O', 'B', 'B', 'B', 'O', 'B', 'B', 'B', 'O']], [{ op: 0, cl: 2 }, { op: 0, cl: 2 }]],
            [[['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'B', 'B', 'B'], ['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'O', 'O', 'O']], [{ op: 1, cl: 2 }, { op: 0, cl: 2 }]],
            [[['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'B', 'B', 'B'], ['B', 'B', 'B', 'O', 'B', 'B', 'B', 'B', 'B', 'B', 'B']], [{ op: 1, cl: 2 }, { op: 1, cl: 1 }]],
            [[['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'B', 'B', 'B'], ['B', 'B', 'B', 'O', 'O', 'O', 'O', 'O', 'O', 'O', 'O']], [{ op: 1, cl: 2 }, { op: 0, cl: 1 }]],
            [[['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'B', 'B', 'B'], ['B', 'B', 'B', 'O', 'B', 'B', 'B', 'O', 'B', 'B', 'B']], [{ op: 1, cl: 2 }, { op: 1, cl: 2 }]],
        ])

        for (const [[seq1, seq2], [expected1, expected2]] of sequences) {
            it(`when checks are in order of ${[seq1, '|', seq2]} make ${[expected1.op, expected2.op]} open incidents and ${[expected1.cl, expected2.cl]} closed incidents.`, async (t) => {
                const startTimes = []
                const endTimes = []
                await runSequence({
                    'https://slowgoogle.com': seq1,
                    'https://reddit.com': seq2,
                }, startTimes, endTimes)
                const openIncidents = await getOpenIncidents_test()
                const closedIncidents = await getClosedIncidents_test()

                const mon1 = inserted[0].id
                const mon2 = inserted[1].id
                t.diagnostic(`open: ${toJSON(openIncidents)}`)
                t.diagnostic(`closed: ${toJSON(closedIncidents)}`)
                t.diagnostic(`open times: ${startTimes}`)
                t.diagnostic(`close times: ${endTimes}`)

                const m1OpenInc = openIncidents.filter(val => val.monitorId === mon1)
                const m1ClosedInc = closedIncidents.filter(val => val.monitorId === mon1)
                const m2OpenInc = openIncidents.filter(val => val.monitorId === mon2)
                const m2ClosedInc = closedIncidents.filter(val => val.monitorId === mon2)

                assert.strictEqual(m1OpenInc.length, expected1.op)
                assert.strictEqual(m2OpenInc.length, expected2.op)
                assert.strictEqual(m1ClosedInc.length, expected1.cl)
                assert.strictEqual(m2ClosedInc.length, expected2.cl)
                if (openIncidents.length) {
                    openIncidents.forEach(val => {
                        assert.ok(startTimes.includes(val.startedAt.toISOString()), `${val.startedAt.toISOString()} not present`)
                    })
                }
                if (closedIncidents.length) {
                    closedIncidents.forEach(val => {
                        assert.ok(endTimes.includes(val.endedAt.toISOString()), `${val.endedAt.toISOString()} not present`)
                    })
                }
            })
        }
    })
})

describe("The main loop", () => {
    before(async () => {
        await truncateTable_test('monitors')
        inserted = await insertMonitors_test({
            orgId: arbitrary_org_id,
            url: 'https://slowgoogle.com',
        }, {
            orgId: process.env.ORG_ID,
            url: 'https://reddit.com',
        })
    })

    it("completes existing operations on abort", async (t) => {
        const controller = new AbortController()
        const startLock = createLock()
        const abortLock = createLock()
        const probeFn = async () => {
            await abortLock.gate
            return probeRes()
        }
        const maxRetries = 3
        let retires = 0

        const runner = createRunner({ probeFn: probeFn })
        const loop = mainLoop(controller.signal, {
            tick: async () => {
                retires++
                if (retires < maxRetries) {
                    t.diagnostic(`Mock waiting`)
                    return { claimed: 0, flushed: 0 }
                }
                t.diagnostic(`Actual tick started, entering main check`)
                startLock.unlock()
                return await runner.tick()
            },
            drain: runner.drain,
        })

        try {
            await startLock.gate
            controller.abort()

            assert.strictEqual(retires, maxRetries)
            assert.strictEqual((await getChecks_test()).length, 0)
        }
        finally {
            abortLock.unlock()
        }
        await loop
        assert.strictEqual((await getChecks_test()).length, inserted.length)
    })

    it("retries gracefully in case of tick error", async (t) => {
        const originalRunner = createRunner({
            probeFn: async () => probeRes()
        })
        const startLock = createLock()
        const abortLock = createLock()
        const controller = new AbortController()
        const lags = []
        const totalRetries = 4
        let lastTime = performance.now()
        let retries = 0

        const tick = async () => {
            const now = performance.now()
            lags.push(Math.round(now - lastTime))
            lastTime = now
            retries++
            if (retries < totalRetries) {
                t.diagnostic(`This is tick ${retries}, retrying`)
                throw new Error("Tick crashed")
            }
            if (retries === totalRetries) {
                t.diagnostic(`This is tick ${retries}, returning once`)
                return await originalRunner.tick()
            }
            startLock.unlock()
            await abortLock.gate
            t.diagnostic(`This is tick ${retries}, aborting and returning`)
            controller.abort()
            return await originalRunner.tick()
        }
        const runner = {
            tick,
            drain: originalRunner.drain,
        }

        const loop = mainLoop(controller.signal, runner)

        try {
            await startLock.gate
            const tolerance = 5

            t.diagnostic(`lags: ${lags}`)
            assert.strictEqual(retries, totalRetries + 1)
            assert.ok(lags[0] >= 0 - tolerance)
            assert.ok(lags[1] >= 1000 - tolerance)
            assert.ok(lags[2] >= 2000 - tolerance)
            assert.ok(lags[3] >= 4000 - tolerance)
            assert.ok(lags[4] < lags[3], 'Timer did not rest')
            assert.strictEqual((await getChecks_test()).length, 0)
        }
        finally {
            abortLock.unlock()
        }

        await loop
        assert.strictEqual((await getChecks_test()).length, inserted.length)
    })
})

after(async () => {
    db.$client.end()
})
