import { AppError } from "../utils/errors.js"
import { validateUrl } from "../utils/validators.js"

export const orgIdHandler = async (req, res, next) => {
    const orgId = process.env.ORG_ID
    if (!orgId) throw new AppError(`Action denied`, { status: 403, code: "FORBIDDEN" })
    res.locals.orgId = orgId
    next()
}

export const bodyUrlChecker = async (req, res, next) => {
    const body = req.body

    if (!validateUrl(body.url)) throw new AppError(`Bad URL`, { status: 400, code: "INVALID_INPUT" })
    body.url = body.url.toLowerCase().trim()
    next()
}
