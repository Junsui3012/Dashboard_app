import supertest from "supertest"
import assert from "node:assert"
import { describe, it, beforeEach, after } from "node:test"
import { initial_seeding } from "../src/db/seed.js"
import { arbitrary_org_id, clearTable, deleteMonitor, getMonitor, getMonitors, insertMonitors, tables } from "../utils/test_utils.js"
import app from "../app.js"
import { db } from "../src/db/db.js"

const api = supertest(app)
const base_url = '/api/monitors'
const toJSON = (rec) => JSON.parse(JSON.stringify(rec))

beforeEach(async () => {
    for (const table of tables) {
        await clearTable(table)
    }

    await initial_seeding()
})

describe('The monitor route', () => {
    let new_rec

    beforeEach(async () => {
        await clearTable('monitors');
        new_rec = (await insertMonitors({
            orgId: process.env.ORG_ID,
            url: "https://example.com/",
        }))[0]
    })

    it('can respond with all monitors returned', async (t) => {
        const response = await api.get(base_url)
            .expect(200)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.length, 1)
        t.diagnostic(`${JSON.stringify(response.body[0], null, 2)}`)
    })

    it('can register a new monitor', async (t) => {
        const db_before = await getMonitors()

        const new_monitor = {
            url: "https://youtube.com/",
        }
        const response = await api.post(base_url)
            .send(new_monitor)
            .expect(201)
            .expect('content-type', /application\/json/)

        const db_after = await getMonitors()
        const db_record = await getMonitor(response.body.id)

        assert.strictEqual(db_after.length, db_before.length + 1)
        assert.deepStrictEqual(response.body, toJSON(db_record))

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('can retreive a specific monitor', async (t) => {
        const response = await api.get(`${base_url}/${new_rec.id}`)
            .expect(200)
            .expect('content-type', /application\/json/)

        assert.deepStrictEqual(response.body, toJSON(new_rec))
        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('can delete monitors', async (t) => {
        const db_before = await getMonitors()

        const response = await api.delete(`${base_url}/${new_rec.id}`)
            .expect(200)
            .expect('content-type', /application\/json/)

        const db_after = await getMonitors()

        assert.strictEqual(db_after.length, db_before.length - 1)
        assert.strictEqual(await getMonitor(new_rec.id), undefined, 'monitor still exists in db')
        assert.deepStrictEqual(response.body, { url: new_rec.url, id: new_rec.id, orgId: new_rec.orgId })

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('can update existing monitors', async (t) => {
        const data = {
            url: 'https://google.com/'
        }

        const response = await api.patch(`${base_url}/${new_rec.id}/new_url`)
            .send(data)
            .expect(200)
            .expect('content-type', /application\/json/)

        const db_record = await getMonitor(new_rec.id)

        assert.deepStrictEqual(response.body, toJSON(db_record))
        assert.strictEqual(response.body.url, data.url)

        t.diagnostic(`${JSON.stringify(response.body, null, 2)}`)
    })

    it('throws when inserting the same url in the same organization', async (t) => {
        const data = {
            url: "https://example.com/",
        }

        const response = await api.post(base_url)
            .send(data)
            .expect(409)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
        t.diagnostic(JSON.stringify(response.body))
    })
})

describe('When referencing a monitor in another organization, the route throws', () => {
    // all tests assume that at least for now, the client belongs to the org in .env

    let main_rec, other_rec

    beforeEach(async () => {
        await clearTable('monitors');

        [other_rec, main_rec] = await insertMonitors({
            orgId: arbitrary_org_id,
            url: "https://example.com/",
        }, {
            orgId: process.env.ORG_ID,
            url: "https://google.com/",
        })
    })

    it('when trying to get a specific monitor', async (t) => {
        const response = await api.get(`${base_url}/${other_rec.id}`)
            .expect(404)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
    })

    it('when trying to delete', async (t) => {
        const response = await api.delete(`${base_url}/${other_rec.id}`)
            .expect(404)
            .expect('content-type', /application\/json/)

        assert.strictEqual(response.body.status, 'error')
        t.diagnostic(JSON.stringify(response.body))
    })

    it('when trying to patch/update', async (t) => {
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
