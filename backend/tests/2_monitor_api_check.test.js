import supertest from "supertest"
import assert from "node:assert"
import { describe, it, beforeEach, after } from "node:test"
import { initial_seeding } from "../src/db/seed.js"
import { arbitrary_org_id, deleteMonitor_test, getMonitor_test, getMonitors_test, insertMonitors_test, tables, truncateTables_test } from "../utils/test_utils.js"
import app from "../app.js"
import { db } from "../src/db/db.js"

const api = supertest.agent(app)
    .set('x-test-user-id', process.env.USER_ID)
const base_url = '/api/monitors'
const toJSON = (rec) => JSON.parse(JSON.stringify(rec))

let other_rec, main_rec

beforeEach(async () => {
    await truncateTables_test()

    await initial_seeding();

    [other_rec, main_rec] = await insertMonitors_test({
        orgId: arbitrary_org_id,
        url: "https://example.com",
    }, {
        orgId: process.env.ORG_ID,
        url: "https://google.com",
    })
})

describe('The GET / monitor route', () => {
    it('can respond with all monitors within the organization only', async (t) => {
        const response = await api.get(base_url)
            .expect(200)
            .expect('content-type', /application\/json/)
        t.diagnostic(`${response.headers}`)
        assert.strictEqual(response.body.length, 1)
        assert.deepStrictEqual(response.body[0], toJSON(main_rec))
        t.diagnostic(`${JSON.stringify(response.body[0], null, 2)}`)
    })

})

describe('The POST / monitor route', () => {
    it('can register a new monitor with valid url', async (t) => {
        const db_before = await getMonitors_test()

        const new_monitor = {
            url: "https://youtube.com/",
        }
        const response = await api.post(base_url)
            .send(new_monitor)
            .expect(201)
            .expect('content-type', /application\/json/)

        const db_after = await getMonitors_test()
        const db_record = await getMonitor_test(response.body.id)

        assert.strictEqual(db_after.length, db_before.length + 1)
        assert.deepStrictEqual(response.body, toJSON(db_record))

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('can register a new monitor with padded url', async (t) => {
        const db_before = await getMonitors_test()

        const new_monitor = {
            url: "  https://youtube.com/\t\n",
        }
        const response = await api.post(base_url)
            .send(new_monitor)
            .expect(201)
            .expect('content-type', /application\/json/)

        const db_after = await getMonitors_test()
        const db_record = await getMonitor_test(response.body.id)

        assert.strictEqual(db_after.length, db_before.length + 1)
        assert.deepStrictEqual(response.body, toJSON(db_record))

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('throws when inserting duplicate url in the same organization', async (t) => {
        const data = {
            url: "https://google.com/",
        }

        const response = await api.post(base_url)
            .send(data)
            .expect(409)
            .expect('content-type', /application\/json/)

        t.diagnostic(JSON.stringify(response.body, null, 2))
        assert.strictEqual(response.body.status, 'error')
    })

    it('throws when inserting without url', async (t) => {
        const data = {}

        const response = await api.post(base_url)
            .send(data)
            .expect(400)
            .expect('content-type', /application\/json/)

        t.diagnostic(JSON.stringify(response.body))
        assert.strictEqual(response.body.status, 'error')
    })

    it('throws when inserting invalid url', async (t) => {
        const data = {
            url: "hello",
        }

        const response = await api.post(base_url)
            .send(data)
            .expect(400)
            .expect('content-type', /application\/json/)

        t.diagnostic(JSON.stringify(response.body, null, 2))
        assert.strictEqual(response.body.status, 'error')
    })

    it('throws when inserting embedded url', async (t) => {
        const data = {
            url: "https://youtube.com is cool",
        }

        const response = await api.post(base_url)
            .send(data)
            .expect(400)
            .expect('content-type', /application\/json/)

        t.diagnostic(JSON.stringify(response.body))
        assert.strictEqual(response.body.status, 'error')
    })
})

describe('The GET /:id monitor route', () => {
    it('can retreive a specific monitor', async (t) => {
        const response = await api.get(`${base_url}/${main_rec.id}`)
            .expect(200)
            .expect('content-type', /application\/json/)

        assert.deepStrictEqual(response.body, toJSON(main_rec))
        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('throws when trying to get from a different organization', async (t) => {
        const response = await api.get(`${base_url}/${other_rec.id}`)
            .expect(404)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
    })
})

describe('The DELETE /:id monitor route', () => {
    it('can delete monitors', async (t) => {
        const db_before = await getMonitors_test()

        const response = await api.delete(`${base_url}/${main_rec.id}`)
            .expect(200)
            .expect('content-type', /application\/json/)

        const db_after = await getMonitors_test()

        assert.strictEqual(db_after.length, db_before.length - 1)
        assert.strictEqual(await getMonitor_test(main_rec.id), undefined, 'monitor still exists in db')
        assert.deepStrictEqual(response.body, { url: main_rec.url, id: main_rec.id, orgId: main_rec.orgId })

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('when trying to delete from a different organization', async (t) => {
        const response = await api.delete(`${base_url}/${other_rec.id}`)
            .expect(404)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
        t.diagnostic(JSON.stringify(response.body))
    })
})

describe('The PATCH /:id monitor route', () => {
    describe("when updating the url", () => {
        it('can update existing monitor url', async (t) => {
            const data = {
                url: 'https://google.com'
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.deepStrictEqual(response.body, toJSON(db_after))
            assert.strictEqual(response.body.url, data.url)

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects patching an invalid value', async (t) => {
            const data = {
                url: 'yellow',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.deepStrictEqual(db_before, db_after)
            assert.strictEqual(response.body.status, 'error')

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects patching an SSRF prone value', async (t) => {
            process.env.ENV_TYPE = 'dev'

            const data = {
                url: 'http://127.0.0.1',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            process.env.ENV_TYPE = 'test'

            assert.deepStrictEqual(db_before, db_after)
            assert.strictEqual(response.body.status, 'error')

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })
    })

    describe('when updating the interval seconds and timeout ms', () => {
        it('can set to an arbitrary value', async (t) => {
            const data = {
                intervalSec: 123,
                timeoutMs: 1897
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 123)
            assert.strictEqual(response.body.timeoutMs, 1897)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a value below minimum', async (t) => {
            const data = {
                intervalSec: 1,
                timeoutMs: 1,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 60)
            assert.strictEqual(response.body.timeoutMs, 1000)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a value above maximum', async (t) => {
            const data = {
                intervalSec: 100_000,
                timeoutMs: 100_000,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 86_400)
            assert.strictEqual(response.body.timeoutMs, 60_000)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a decimal value with .0', async (t) => {
            const data = {
                intervalSec: 100.0,
                timeoutMs: 5010.0,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 100)
            assert.strictEqual(response.body.timeoutMs, 5010)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a string value', async (t) => {
            const data = {
                intervalSec: '123',
                timeoutMs: '4321',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 123)
            assert.strictEqual(response.body.timeoutMs, 4321)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a scientific string value', async (t) => {
            const data = {
                intervalSec: '1e3',
                timeoutMs: '2e4',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 1000)
            assert.strictEqual(response.body.timeoutMs, 20_000)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a hex string value', async (t) => {
            const data = {
                intervalSec: '0x3d',
                timeoutMs: '0x4E20',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 61)
            assert.strictEqual(response.body.timeoutMs, 20_000)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('accepts timeout = (interval / 2)', async (t) => {
            const data = {
                intervalSec: 80,
                timeoutMs: 40_000,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.intervalSec, 80)
            assert.strictEqual(response.body.timeoutMs, 40_000)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects an arbitrary decimal value', async (t) => {
            const data = {
                timeoutMs: 100.5,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.status, 'error')
            assert.deepStrictEqual(db_before, db_after)

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects any other kind of value', async (t) => {
            const data = {
                intervalSec: new Date(),
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.deepStrictEqual(db_before, db_after)
            assert.strictEqual(response.body.status, 'error')

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects timeout > (interval / 2)', async (t) => {
            const data = {
                intervalSec: 80,
                timeoutMs: 40_001,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.deepStrictEqual(db_before, db_after)
            assert.strictEqual(response.body.status, 'error')

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })
    })

    describe('when updating the boolean flags', () => {
        it('can set to a valid boolean', async (t) => {
            const data = {
                disabled: true,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.disabled, true)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('can handle a string value', async (t) => {
            const data = {
                strictSuccess: 'true',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(200)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.strictEqual(response.body.strictSuccess, true)
            assert.deepStrictEqual(response.body, toJSON(db_after))

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects an arbitrary string', async (t) => {
            const data = {
                disabled: 'monday',
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.deepStrictEqual(db_before, db_after)
            assert.strictEqual(response.body.status, 'error')

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })

        it('rejects any other kind of value', async (t) => {
            const data = {
                strictSuccess: 0,
            }
            const db_before = await getMonitor_test(main_rec.id)

            const response = await api.patch(`${base_url}/${main_rec.id}`)
                .send(data)
                .expect(400)
                .expect('content-type', /application\/json/)

            const db_after = await getMonitor_test(main_rec.id)

            assert.deepStrictEqual(db_before, db_after)
            assert.strictEqual(response.body.status, 'error')

            t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
        })
    })

    it('throws when trying to patch/update from different organization', async (t) => {
        const response = await api.patch(`${base_url}/${other_rec.id}`)
            .send({
                url: 'https://bing.com/',
                intervalSec: 120,
            })
            .expect(404)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
    })
})

after(async () => {
    await db.$client.end()
})
