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

describe('The PATCH /:id/new_url monitor route', () => {
    it('can update existing monitors', async (t) => {
        const data = {
            url: 'https://google.com'
        }

        const response = await api.patch(`${base_url}/${main_rec.id}/new_url`)
            .send(data)
            .expect(200)
            .expect('content-type', /application\/json/)

        const db_record = await getMonitor_test(main_rec.id)

        assert.deepStrictEqual(response.body, toJSON(db_record))
        assert.strictEqual(response.body.url, data.url)

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('throws when trying to patch/update from different organization', async (t) => {
        const response = await api.patch(`${base_url}/${other_rec.id}/new_url`)
            .send({ url: 'https://bing.com/' })
            .expect(404)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
    })
})

after(async () => {
    await db.$client.end()
})
