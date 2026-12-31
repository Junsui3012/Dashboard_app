import express from "express"
import { bodyUrlChecker, orgIdHandler, patchBodyHandler } from "../../middlewares/monitor_handlers.js"
import { AppError } from "../../utils/errors.js"
import { withUserId } from "../db/guc.js"
import { fakeAuth } from "../../middlewares/fake_auth.js"
import { deleteMonitor, getMonitor, getMonitors, insertMonitor, patchMonitor } from "../repos/monitors.repo.js"
import { validateBoolean, validateIntervalSeconds, validateTimeoutMs } from "../../utils/validators.js"
import { rangeToSeconds } from "../../utils/duration.js"
import { getIncidentStats, getSeries, getStats } from "../repos/stats.repo.js"

const monitorRouter = express.Router()

// attaches orgId to res.locals object
monitorRouter.use(orgIdHandler)

// attaches userId to req.user.id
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
        req.user.id,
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
        req.user.id,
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
        strictSuccess: validateBoolean(body.strictSuccess),
    }
    const [new_monitor] = await withUserId(
        req.user.id,
        async (tx) =>
            insertMonitor(args, tx)
    )

    return res.status(201).json(new_monitor)
})

// attempts to delete a monitor within an organization
monitorRouter.delete("/:id", async (req, res) => {
    const deleted = await withUserId(
        req.user.id,
        async (tx) =>
            deleteMonitor({
                orgId: res.locals.orgId,
                monitorId: req.params.id,
            }, tx)
    )

    if (deleted.length === 0) throw new AppError(`Monitor not found`, { status: 404, code: "NOT_FOUND" })
    return res.json(deleted[0])
})

// attempts to change the url within an organization
monitorRouter.patch('/:id', patchBodyHandler, async (req, res) => {
    const body = req.body
    const args = {
        orgId: res.locals.orgId,
        monitorId: req.params.id,
        url: body.url,
        disabled: body.disabled,
        intervalSec: body.intervalSec,
        timeoutMs: body.timeoutMs,
        strictSuccess: body.strictSuccess,
    }
    const updated = await withUserId(
        req.user.id,
        async (tx) =>
            patchMonitor(args, tx)
    )

    if (updated.length === 0) throw new AppError(`Monitor not found`, { status: 404, code: "NOT_FOUND" })
    return res.json(updated[0])
})

// provides a summary of the checks along with the last check and last incident in the provided time period
monitorRouter.get('/:id/stats', async (req, res) => {
    const body = req.body
    const monitorId = req.params.id
    const orgId = res.locals.orgId
    const { range, anchor } = req.query
    if (!range) throw new AppError('A range is required for stats', { status: 400, code: 'INVALID_INPUT' })

    const periodSeconds = rangeToSeconds(range)
    if (periodSeconds === null) throw new AppError('Invalid range and/or anchor syntax', { status: 400, code: 'INVALID_INPUT' })
    let before
    if (!anchor) before = 0
    else {
        before = rangeToSeconds(anchor)
        if (!before) throw new AppError('Invalid range and/or anchor syntax', { status: 400, code: 'INVALID_INPUT' })
    }

    const stats = await withUserId(
        req.user.id,
        async (tx) =>
            getStats({
                periodSeconds,
                before,
                monitorId,
                orgId,
            }, tx)
    )

    if (!stats) throw new AppError('Monitor not found', { status: 404, code: 'NOT_FOUND' })
    return res.json(stats)
})

// provides a series of summary of the checks in buckets of provided size within the provided time period
monitorRouter.get('/:id/series', async (req, res) => {
    const body = req.body
    const monitorId = req.params.id
    const orgId = res.locals.orgId
    const { range, anchor, bucket_size } = req.query
    if (!range || !bucket_size) throw new AppError('Range and bucket size are required for series', { status: 400, code: 'INVALID_INPUT' })

    const periodSeconds = rangeToSeconds(range)
    const bucketSizeSeconds = rangeToSeconds(bucket_size)
    if (periodSeconds === null || bucketSizeSeconds === null) throw new AppError('Invalid range, bucket size and/or anchor syntax', { status: 400, code: 'INVALID_INPUT' })
    let before
    if (!anchor) before = 0
    else {
        before = rangeToSeconds(anchor)
        if (!before) throw new AppError('Invalid range and/or anchor syntax', { status: 400, code: 'INVALID_INPUT' })
    }

    const series = await withUserId(
        req.user.id,
        async (tx) =>
            getSeries({
                bucketSizeSeconds,
                periodSeconds,
                before,
                monitorId,
                orgId,
            }, tx)
    )

    if (!series) throw new AppError('Monitor not found', { status: 404, code: 'NOT_FOUND' })
    return res.json(series)
})

// provides a summary of the incidents in the provided time period
monitorRouter.get('/:id/incidents', async (req, res) => {
    const body = req.body
    const monitorId = req.params.id
    const orgId = res.locals.orgId
    const { range, anchor } = req.query
    if (!range) throw new AppError('A range is required for stats', { status: 400, code: 'INVALID_INPUT' })

    const periodSeconds = rangeToSeconds(range)
    if (periodSeconds === null) throw new AppError('Invalid range and/or anchor syntax', { status: 400, code: 'INVALID_INPUT' })
    let before
    if (!anchor) before = 0
    else {
        before = rangeToSeconds(anchor)
        if (!before) throw new AppError('Invalid range and/or anchor syntax', { status: 400, code: 'INVALID_INPUT' })
    }

    const incidents = await withUserId(
        req.user.id,
        async (tx) =>
            getIncidentStats({
                periodSeconds,
                before,
                monitorId,
                orgId,
            }, tx)
    )

    if (!incidents) throw new AppError('Monitor not found', { status: 404, code: 'NOT_FOUND' })
    return res.json(incidents)
})

export default monitorRouter
