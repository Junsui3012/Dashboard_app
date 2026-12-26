import express from "express"
import { db } from "../db/db.js"
import { monitors } from "../db/schema.js"
import { and, eq } from "drizzle-orm"
import { bodyUrlChecker, orgIdHandler } from "../../middlewares/monitor_handlers.js"
import { AppError } from "../../utils/errors.js"
import { withUserId } from "../db/guc.js"
import { fakeAuth } from "../../middlewares/fake_auth.js"
import { deleteMonitor, getMonitor, getMonitors, insertMonitor } from "../repos/monitors.repo.js"
import { validateBoolean, validateIntervalSeconds, validateTimeoutMs } from "../../utils/validators.js"

const monitorRouter = express.Router()

// attaches orgId to res.locals object
monitorRouter.use(orgIdHandler)

// attaches userId to req.users.id
monitorRouter.use(fakeAuth)

// checks if ID is provided
monitorRouter.param("id", async (req, res, next, id) => {
    const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!ID_RE.test(id)) throw new AppError(`Invalid id format: ${id}`, { status: 400, code: "INVALID_INPUT" })
    return next()
})

// gets all monitors registered by the organization
monitorRouter.get("/", async (req, res) => {
    const db_result = await withUserId(
        req.user,
        async (tx) =>
            getMonitors({
                orgId: res.locals.orgId,
            }, tx)
    )

    return res.json(db_result)
})

// gets one specific monitor as long as it's registered by the organization
monitorRouter.get("/:id", async (req, res) => {
    const db_result = await withUserId(
        req.user,
        async (tx) =>
            getMonitor({
                orgId: res.locals.orgId,
                monitorId: req.params.id,
            }, tx)
    )

    if (db_result.length === 0) throw new AppError(`Monitor not found`, { status: 404, code: "NOT_FOUND" })
    return res.json(db_result[0])
})

// adds new monitor for the organization
monitorRouter.post("/", bodyUrlChecker, async (req, res) => {
    const body = req.body
    const args = {
        orgId: res.locals.orgId,
        url: body.url,
        disabled: validateBoolean(body.disabled),
        intervalSec: validateIntervalSeconds(body.intervalSec),
        timeoutMs: validateTimeoutMs(body.timeoutMs),
        strictSuccess: validateBoolean(body.strictSuccess)
    }
    const [new_monitor] = await withUserId(
        req.user,
        async (tx) =>
            insertMonitor(args, tx)
    )

    return res.status(201).json(new_monitor)
})

// attempts to delete a monitor within an organization
monitorRouter.delete("/:id", async (req, res) => {
    const deleted = await withUserId(
        req.user,
        async (tx) =>
            deleteMonitor({
                orgId: res.locals.orgId,
                monitorId: req.params.id,
            })
    )

    if (deleted.length === 0) throw new AppError(`Monitor not found`, { status: 404, code: "NOT_FOUND" })
    return res.json(deleted[0])
})

// attempts to change the url within an organization
monitorRouter.patch('/:id/new_url', bodyUrlChecker, async (req, res) => {
    const body = req.body
    const monitor_id = req.params.id
    const updated = await withUserId(
        req.user,
        async (tx) =>
            tx.update(monitors)
                .set({
                    url: body.url,
                })
                .where(and(eq(monitors.orgId, res.locals.orgId), eq(monitors.id, monitor_id)))
                .returning()
    )

    if (updated.length === 0) throw new AppError(`Monitor not found`, { status: 404, code: "NOT_FOUND" })
    return res.json(updated[0])
})

export default monitorRouter
