import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { initial_seeding } from "../src/db/seed.js"
import { truncateTables_test, insertMonitors_test, arbitrary_org_id, truncateTable_test, alignChecksNow_test, clearTable_test, getOpenIncidents_test, getClosedIncidents_test, insertIncidents_test, getMonitor_test } from "../utils/test_utils.js"
import { createRunner } from "../src/worker/tick.js"
import assert from "node:assert"
import { db } from "../src/db/db.js"
import { incidents, monitors } from "../src/db/schema.js"
import { eq, sql } from "drizzle-orm"

let probeFn
const runner = createRunner({ probeFn: async ({ url }) => await probeFn(url) })

const toJSON = (obj) => JSON.stringify(obj, null, 2)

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
beforeEach(async () => {
    await truncateTable_test('checks')
    await alignChecksNow_test()
})
afterEach(async () => {
    await clearTable_test('incidents')
    await truncateTable_test('checks')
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
console.log(toJSON(times))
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

const runSequence = async (seq, startTimes, endTimes) => {
    const n = Object.values(seq)[0].length
    for (let i = 0; i < n; i++) {
        await alignChecksNow_test()
        probeFn = async (url) => {
            return createCheck(seq[url][i], i + 1)
        }
        await runner.tick()
        const res = await runner.drain()
        if (res.details?.startedIncidents) {
            startTimes.push(times[`t${i + 1}`].toISOString())
        }
        if (res.details?.endedIncidents) {
            endTimes.push(times[`t${i + 1}`].toISOString())
        }
    }
}

describe("Incident behaviour", () => {
    before(async () => {
        await truncateTable_test('monitors')
        inserted = await insertMonitors_test({
            orgId: arbitrary_org_id,
            url: 'https://slowgoogle.com',
        })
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
})

describe("Incident behaviour on two independent monitors", () => {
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

describe("Incident behaviour when drifts occur", () => {
    before(async () => {
        await truncateTable_test('monitors')
        inserted = await insertMonitors_test({
            orgId: arbitrary_org_id,
            url: 'https://slowgoogle.com',
        })
    })

    it("when there exists an incident but monitor has no pointer to it and the next check is ok", async (t) => {
        const monitorId = inserted[0].id
        const insertedIncident = await insertIncidents_test({
            monitorId,
            startedAt: times['t1'],
            errorType: 'other',
        })

        probeFn = async (url) => {
            return createCheck('O', 2)
        }
        await runner.tick()
        const flushRes = await runner.drain()
        const incident = (await getClosedIncidents_test())[0]
        const monitor = (await getMonitor_test(monitorId))
        t.diagnostic(`Incident: ${toJSON(incident)}`)
        t.diagnostic(`Monitor: ${toJSON(monitor)}`)

        assert.ok(incident)
        assert.strictEqual(flushRes.details.endedIncidents, 1)
        assert.strictEqual(monitor.openIncidentId, null)
        assert.strictEqual(incident.endedAt.toISOString(), times['t2'].toISOString())
    })

    it("when there exists an incident but monitor has no pointer to it and the next check is bad", async (t) => {
        const monitorId = inserted[0].id
        const insertedIncident = await insertIncidents_test({
            monitorId,
            startedAt: times['t1'],
            errorType: 'other',
        })

        probeFn = async (url) => {
            return createCheck('B', 2)
        }
        await runner.tick()
        const flushRes = await runner.drain()
        const incident = (await getOpenIncidents_test())[0]
        const monitor = (await getMonitor_test(monitorId))
        t.diagnostic(`Incident: ${toJSON(incident)}`)
        t.diagnostic(`Monitor: ${toJSON(monitor)}`)

        assert.ok(incident)
        assert.strictEqual(monitor.openIncidentId, incident.id)
        assert.strictEqual(incident.endedAt, null)
    })

    it("when the monitor has a stale incident id and the next check is ok", async (t) => {
        const monitorId = inserted[0].id
        const endingTime = times['t2']
        const insertedIncident = await insertIncidents_test({
            monitorId,
            startedAt: times['t1'],
            endedAt: endingTime,
            errorType: 'other',
        })
        await db.update(monitors).set({ openIncidentId: sql`${insertedIncident[0].id}::uuid` }).where(eq(monitors.id, monitorId))

        probeFn = async (url) => {
            return createCheck('O', 1)
        }
        await runner.tick()
        const flushRes = await runner.drain()
        const incident = (await getClosedIncidents_test())[0]
        const monitor = await getMonitor_test(monitorId)
        t.diagnostic(`Incident: ${toJSON(incident)}`)
        t.diagnostic(`Monitor: ${toJSON(monitor)}`)

        assert.notStrictEqual(monitor.openIncidentId, incident.id)
        assert.strictEqual(incident.endedAt.toISOString(), endingTime.toISOString())
    })

    it("when the monitor has a stale incident id and the next check is bad", async (t) => {
        const monitorId = inserted[0].id
        const endingTime = times['t2']
        const insertedIncident = await insertIncidents_test({
            monitorId,
            startedAt: times['t1'],
            endedAt: endingTime,
            errorType: 'other',
        })
        await db.update(monitors).set({ openIncidentId: sql`${insertedIncident[0].id}::uuid` }).where(eq(monitors.id, monitorId))

        probeFn = async (url) => {
            return createCheck('B', 1)
        }
        await runner.tick()
        const flushRes = await runner.drain()
        const incident = (await getClosedIncidents_test())[0]
        const monitor = await getMonitor_test(monitorId)
        t.diagnostic(`Incident: ${toJSON(incident)}`)
        t.diagnostic(`Monitor: ${toJSON(monitor)}`)

        assert.notStrictEqual(monitor.openIncidentId, incident.id)
        assert.strictEqual(incident.endedAt.toISOString(), endingTime.toISOString())
    })

    it("when the monitor has a stale incident id but there's a new open incident and the next check is ok", async (t) => {
        const monitorId = inserted[0].id
        const endingTime = times['t4']
        const insertedIncident = await insertIncidents_test({
            monitorId,
            startedAt: times['t1'],
            endedAt: times['t2'],
            errorType: 'other',
        }, {
            monitorId,
            startedAt: times['t3'],
            errorType: 'other',
        })
        await db.update(monitors).set({ openIncidentId: sql`${insertedIncident[0].id}::uuid` }).where(eq(monitors.id, monitorId))

        probeFn = async (url) => {
            return createCheck('O', 4)
        }
        await runner.tick()
        const flushRes = await runner.drain()
        const incident = (await getClosedIncidents_test())[1]
        const monitor = await getMonitor_test(monitorId)
        t.diagnostic(`Incident: ${toJSON(incident)}`)
        t.diagnostic(`Monitor: ${toJSON(monitor)}`)

        assert.ok(incident)
        assert.strictEqual(flushRes.details.endedIncidents, 1)
        assert.strictEqual(monitor.openIncidentId, null)
        assert.strictEqual(incident.endedAt.toISOString(), endingTime.toISOString())
    })

    it("when the monitor has a stale incident id but there's a new open incident and the next check is bad", async (t) => {
        const monitorId = inserted[0].id
        const insertedIncident = await insertIncidents_test({
            monitorId,
            startedAt: times['t1'],
            endedAt: times['t2'],
            errorType: 'other',
        }, {
            monitorId,
            startedAt: times['t3'],
            errorType: 'other',
        })
        await db.update(monitors).set({ openIncidentId: sql`${insertedIncident[0].id}::uuid` }).where(eq(monitors.id, monitorId))

        probeFn = async (url) => {
            return createCheck('B', 4)
        }
        await runner.tick()
        const flushRes = await runner.drain()
        const incident = (await getOpenIncidents_test())[0]
        const monitor = await getMonitor_test(monitorId)
        t.diagnostic(`Incident: ${toJSON(incident)}`)
        t.diagnostic(`Monitor: ${toJSON(monitor)}`)

        assert.ok(incident)
        assert.strictEqual(monitor.openIncidentId, incident.id)
        assert.strictEqual(incident.endedAt, null)
    })

})

after(async () => {
    db.$client.end()
})
