import { AppError } from "../utils/errors.js"
import { validateBoolean, validateIntervalSeconds, validateTimeoutMs, validateUrl } from "../utils/validators.js"

export const orgIdHandler = async (req, res, next) => {
    const orgId = process.env.ORG_ID
    if (!orgId) return next(new AppError(`Action denied`, { status: 403, code: "FORBIDDEN" }))
    res.locals.orgId = orgId
    return next()
}

export const bodyUrlChecker = (req, res, next) => {
    try {
        req.body.url = validateUrl(req.body.url)
        return next()
    }
    catch (err) {
        return next(err)
    }
}

const validators = new Map([
    ['url', validateUrl],
    ['intervalSec', validateIntervalSeconds],
    ['timeoutMs', validateTimeoutMs],
    ['disabled', validateBoolean],
    ['strictSuccess', validateBoolean],
])

export const patchBodyHandler = (req, res, next) => {
    try {
        const body = req.body ?? {}

        let count = 0
        for (const [field, validator] of validators) {
            if (body[field] === undefined) continue
            body[field] = validator(body[field])
            if (body[field] === undefined) throw new AppError(`Invalid ${field}`, { status: 400, code: 'INVALID_INPUT' })
            count++
        }

        if (count === 0) throw new AppError(`No fields to update`, { status: 400, code: 'INVALID_INPUT' })

        return next()
    }
    catch (err) {
        return next(err)
    }
}
