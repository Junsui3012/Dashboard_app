import { before, after, describe, it } from "node:test"
import { createServer, IncomingMessage, Server, ServerResponse } from "http"
import assert from "assert"
import { probe } from "../src/checker/probe.js"
import { AppError } from "../utils/errors.js"

const toJSON = (obj) => JSON.stringify(obj, null, 2)
/**
 * @type {Server}
 */
let server
/**
 * @type {(req: IncomingMessage, res: ServerResponse) => void}
 */
let handler // changes on each request
let baseURL

before(async () => {
    server = createServer((req, res) => handler(req, res))
    await new Promise(resolve => server.listen(0, resolve)) // port 0 means any random available port
    // we need to wrap it in a promise because server.listen is asynchronous but
    // doesn't return a promise. Because of this, the function returns early
    // but the server hasn't actually started until the callback function is
    // executed, that's why we wait for the promise to resolve.
    baseURL = `http://localhost:${server.address().port}`
})

// Input Validation
describe("Probe function input url validation", () => {
    it("will return an ok object for valid url", async (t) => {
        const tempUrl = "https://google.com"
        const result = await probe({ url: tempUrl })
        assert.strictEqual(result.status, "ok")
        assert.strictEqual(result.httpStatus, 200)
        t.diagnostic(toJSON(result))
    })

    it("will return an ok object for url with leading and trailing whitespaces", async (t) => {
        const tempUrl = "   https://google.com\t\n"
        const result = await probe({ url: tempUrl })
        assert.strictEqual(result.status, "ok")
        assert.strictEqual(result.httpStatus, 200)
        t.diagnostic(toJSON(result))
    })

    it("will throw an AppError when using non-url", async () => {
        const tempUrl = "hello"
        await assert.rejects(async () => await probe({ url: tempUrl }), AppError, "Probe didn't throw an AppError")
        await assert.rejects(async () => await probe({ url: tempUrl, strictSuccess: true }), AppError, "Probe didn't throw an AppError")
    })

    it("will throw an AppError when url embeded in text", async () => {
        const tempUrl = "https://google.com in string"
        await assert.rejects(async () => await probe({ url: tempUrl }), AppError, "Probe didn't throw an AppError")
        await assert.rejects(async () => await probe({ url: tempUrl, strictSuccess: true }), AppError, "Probe didn't throw an AppError")
    })

    it("will throw an AppError when using incorrect protocol", async () => {
        const tempUrl = "ftp://test.rebex.net"
        await assert.rejects(async () => await probe({ url: tempUrl }), AppError, "Probe didn't throw an AppError")
        await assert.rejects(async () => await probe({ url: tempUrl, strictSuccess: true }), AppError, "Probe didn't throw an AppError")
    })
})

// HTTP error (lenient)
describe("Lenient probe function requesting from an active server", () => {
    let statusCode

    before(() => {
        handler = (req, res) => { res.writeHead(statusCode).end() }
    })

    it("will give an ok object when status code is 2XX", async (t) => {
        statusCode = 200
        const result = await probe({ url: baseURL })
        assert.strictEqual(result.status, "ok")
        assert.strictEqual(result.httpStatus, 200)
        t.diagnostic(toJSON(result))
    })

    it("will give an ok object when status code is 4XX", async (t) => {
        statusCode = 400
        const result = await probe({ url: baseURL })
        assert.strictEqual(result.status, "ok")
        assert.strictEqual(result.httpStatus, 400)
        t.diagnostic(toJSON(result))
    })

    it("will give a bad object when status code is 5XX", async (t) => {
        statusCode = 500
        const result = await probe({ url: baseURL })
        assert.strictEqual(result.status, "bad")
        assert.strictEqual(result.errorType, "http_error")
        t.diagnostic(toJSON(result))
    })
})

// HTTP error (strict)
describe("Strict probe function requesting from an active server", () => {
    let statusCode

    before(() => {
        handler = (req, res) => { res.writeHead(statusCode).end() }
    })

    it("will give an ok object when status code is 2XX", async (t) => {
        statusCode = 200
        const result = await probe({ url: baseURL, strictSuccess: true })
        assert.strictEqual(result.status, "ok")
        assert.strictEqual(result.httpStatus, 200)
        t.diagnostic(toJSON(result))
    })

    it("will give a bad object when status code is 4XX", async (t) => {
        statusCode = 400
        const result = await probe({ url: baseURL, strictSuccess: true })
        assert.strictEqual(result.status, "bad")
        assert.strictEqual(result.errorType, "http_error")
        t.diagnostic(toJSON(result))
    })

    it("will give a bad object when status code is 5XX", async (t) => {
        statusCode = 500
        const result = await probe({ url: baseURL, strictSuccess: true })
        assert.strictEqual(result.status, "bad")
        assert.strictEqual(result.errorType, "http_error")
        t.diagnostic(toJSON(result))
    })
})

// Connection refused
describe("Probe function requesting from an inactive server", () => {
    let tempUrl

    before(async () => {
        // Closed temporary server to simulate connection refusal
        const tempServer = createServer((req, res) => { res.end() })
        await new Promise(resolve => tempServer.listen(0, resolve))
        const { port: tempPort } = tempServer.address()
        tempUrl = `http://localhost:${tempPort}`
        await new Promise(resolve => tempServer.close(resolve))
    })

    it("will give a bad object when the server is not listening", async (t) => {
        const result = await probe({ url: tempUrl })
        assert.strictEqual(result.status, "bad")
        assert.strictEqual(result.errorType, "connection_refused")
        t.diagnostic(toJSON(result))
    })
})

// Timeout
describe("Probe function requesting from an unresponsive server", () => {
    before(() => {
        // never closing response object to simulate long waiting
        handler = (req, res) => { return }
    })

    it("will give a bad object after the default timeout (10s)", async (t) => {
        const result = await probe({ url: baseURL })
        assert.strictEqual(result.status, "bad")
        assert.ok(result.latency >= 10_000, "Probe didn't wait long enough")
        assert.strictEqual(result.errorType, "timeout")
        t.diagnostic(toJSON(result))
    })

    it("will give a bad object after a 1s timeout (minimum)", async (t) => {
        const result = await probe({ url: baseURL, timeoutMs: 1_000 })
        assert.strictEqual(result.status, "bad")
        assert.ok(result.latency >= 1_000, "Probe didn't wait long enough")
        assert.strictEqual(result.errorType, "timeout")
        t.diagnostic(toJSON(result))
    })

    it("will give a bad object after a 60s timeout (maximum)", async (t) => {
        const result = await probe({ url: baseURL, timeoutMs: 60_000 })
        assert.strictEqual(result.status, "bad")
        assert.ok(result.latency >= 60_000, "Probe didn't wait long enough")
        assert.strictEqual(result.errorType, "timeout")
        t.diagnostic(toJSON(result))
    })
})

// DNS failure
describe("Probe function requesting from an unresolvable host", () => {
    it("will give a bad object when the DNS lookup fails", async (t) => {
        // .invalid is reserved and guaranteed to never resolve
        const result = await probe({ url: "http://non-existent-address.invalid" })
        assert.strictEqual(result.status, "bad")
        assert.strictEqual(result.errorType, "dns_failure")
        t.diagnostic(toJSON(result))
    })
})

// Other/Miscellaneous
describe("Probe function requesting from a misbehaving server", () => {
    it("will give a bad object when the server destroys the connection", async (t) => {
        // Destroying the socket mid request
        handler = (req, res) => {
            req.socket.destroy()
        }

        const result = await probe({ url: baseURL })
        assert.strictEqual(result.status, 'bad')
        assert.strictEqual(result.errorType, 'other')
        t.diagnostic(toJSON(result))
    })

    it("will give a bad object when the server response headers are too large", async (t) => {
        handler = (req, res) => {
            res.writeHead(200, { "x-big-header": "a".repeat(100_000) }).end()
        }

        const result = await probe({ url: baseURL })
        assert.strictEqual(result.status, 'bad')
        assert.strictEqual(result.errorType, 'other')
        t.diagnostic(toJSON(result))
    })
})

after(async () => {
    await new Promise(resolve => server.close(resolve))
})
