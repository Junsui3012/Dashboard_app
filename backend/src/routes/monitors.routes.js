import express from "express"
import { db } from "../db/db.js"
import { monitors } from "../db/schema.js"
import { and, eq } from "drizzle-orm"
import { bodyUrlChecker, orgIdHandler } from "../../middlewares/monitor_handlers.js"
import { AppError } from "../../utils/errors.js"
import { withUserId } from "../db/guc.js"
import { fakeAuth } from "../../middlewares/fake_auth.js"

const monitorRouter = express.Router()

// attaches orgId to res.locals object
monitorRouter.use(orgIdHandler)

// attaches userId to req.users.id
monitorRouter.use(fakeAuth)

// checks if ID is provided
monitorRouter.param("id", (req, res, next, id) => {
    const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!ID_RE.test(id)) throw new AppError(`Invalid id format: ${id}`, { status: 400, code: "INVALID_INPUT" })
    return next()
})

// gets all monitors registered by the organization
monitorRouter.get("/", async (req, res) => {
    const db_result = await withUserId(
        req.get('x-test-user-id'),
        async (tx) => tx.select().from(monitors).where(eq(monitors.orgId, res.locals.orgId))
    )

    return res.json(db_result)
})

// gets one specific monitor as long as it's registered by the organization
monitorRouter.get("/:id", async (req, res) => {
    const monitor_id = req.params.id
    const db_result = await withUserId(
        req.get('x-test-user-id'),
        async (tx) => tx.select()
            .from(monitors)
            .where(and(eq(monitors.orgId, res.locals.orgId), eq(monitors.id, monitor_id)))
    )
    if (db_result.length === 0) throw new AppError(`Monitor not found`, { status: 404, code: "NOT_FOUND" })
    return res.json(db_result[0])
})

// adds new monitor for the organization
monitorRouter.post("/", bodyUrlChecker, async (req, res) => {
    const body = req.body
    const [new_monitor] = await withUserId(
        req.get('x-test-user-id'),
        async (tx) =>
            tx.insert(monitors)
                .values({
                    orgId: res.locals.orgId,
                    url: body.url,
                    disabled: body.disabled,
                    intervalSec: body.interval_seconds,
                    timeoutMs: body.timeout_ms,
                    createdAt: body.created_at,
                    strictSuccess: body.strictSuccess,
                })
                .returning()
    )

    return res.status(201).json(new_monitor)
})

// attempts to delete a monitor within an organization
monitorRouter.delete("/:id", async (req, res) => {
    const monitor_id = req.params.id
    const deleted = await withUserId(
        req.get('x-test-user-id'),
        async (tx) =>
            tx.delete(monitors)
                .where(and(eq(monitors.id, monitor_id), eq(monitors.orgId, res.locals.orgId)))
                .returning({
                    id: monitors.id,
                    orgId: monitors.orgId,
                    url: monitors.url,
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
        req.get('x-test-user-id'),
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
