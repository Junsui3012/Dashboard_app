import { AppError } from "../utils/errors.js"
import { validateUrl } from "../utils/validators.js"
import { parse } from "tldts"

export const orgIdHandler = async (req, res, next) => {
    const orgId = process.env.ORG_ID
    if (!orgId) throw new AppError(`Action denied`, { status: 403, code: "FORBIDDEN" })
    res.locals.orgId = orgId
    next()
}

export const bodyUrlChecker = (req, res, next) => {
    try {
        const url = req.body.url
        if (typeof url !== 'string') {
            throw new Error("URL must be a string")
        }

        const trimmed = url.trim()
        if (!trimmed.length) throw new Error("Empty URL")
        if (trimmed.length > 2048) throw new Error("URL too large")

        // check if protocol already exists, if yes, keep otherwise append default 'https:'
        const defaultProtocol = 'https:'
        const hasProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
        const withProtocol = hasProtocol ? trimmed : `${defaultProtocol}//${trimmed}`

        // create url parser object
        const urlObj = new URL(withProtocol)
        if (!['http:', 'https:'].includes(urlObj.protocol)) throw new Error("Invalid protocol")
        if (urlObj.username || urlObj.password) throw new Error("Credentials not allowed")

        // extracting the hostname and removing trailing dots
        const hostname = urlObj.hostname
            .toLowerCase()
            .replace(/\.+$/, '')

        // hostname must be a known public TLD
        const { domain, isIcann, isSpecialUse } = parse(hostname, { detectSpecialUse: true })
        if (!domain || !isIcann || isSpecialUse) {
            throw new Error("Hostname is not valid public domain")
        }

        // cleaning the path of url, removing trailing and repeated /s
        const cleanPath = urlObj.pathname.replace(/\/+/g, '/').replace(/\/+$/, '')

        req.body.url = `${urlObj.protocol}//${hostname}${urlObj.port ? `:${urlObj.port}` : ""}${cleanPath}`

        next()
    }
    catch (err) {
        next(new AppError(`Bad URL`, { status: 400, code: "INVALID_INPUT", source: err }))
    }
}
