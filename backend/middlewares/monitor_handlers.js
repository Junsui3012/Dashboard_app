import { AppError } from "../utils/errors.js"
import { validateUrl } from "../utils/validators.js"

export const orgIdHandler = async (req, res, next) => {
    const orgId = process.env.ORG_ID
    if (!orgId) next(new AppError(`Action denied`, { status: 403, code: "FORBIDDEN" }))
    res.locals.orgId = orgId
    next()
}

export const bodyUrlChecker = (req, res, next) => {
    try {
        req.body.url = validateUrl(req.body.url)
        next()
    }
    catch (err) {
        next(err)
    }
}
