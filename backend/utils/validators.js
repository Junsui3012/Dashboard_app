import { parse } from "tldts"
import { AppError } from "./errors.js"
import { ENV_TYPE } from "../config/env_vars.js"

export const validateUrl = (url) => {
    try {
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
        const allowLocal = ENV_TYPE === 'test' &&
            (['localhost', '127.0.0.1', '[::1]'].includes(hostname) || /^\S+\.invalid$/.test(hostname))
        if (!allowLocal) {
            const { domain, isIcann, isSpecialUse } = parse(hostname, { detectSpecialUse: true })
            if (!domain || !isIcann || isSpecialUse) {
                throw new Error("Hostname is not valid public domain")
            }
        }

        // cleaning the path of url, removing trailing and repeated /s
        const cleanPath = urlObj.pathname.replace(/\/+/g, '/').replace(/\/+$/, '')

        return `${urlObj.protocol}//${hostname}${urlObj.port ? `:${urlObj.port}` : ""}${cleanPath}`
    }
    catch (err) {
        throw new AppError(`Bad URL`, { status: 400, code: "INVALID_INPUT", source: err })
    }
}

export const clampRange = (num, low, high) => {
    if (num > high) return high
    else if (num < low) return low
    else return num
}

export const validateIntervalSeconds = (seconds) => {
    let num = seconds

    if (typeof num === 'string') {
        num = num.trim()
        if (num === '') return undefined
    }
    else if (typeof num !== 'number') return undefined

    num = Number(num)

    if (!Number.isSafeInteger(num)) return undefined

    return clampRange(num, 60, 86_400)
}

export const validateTimeoutMs = (ms) => {
    let num = ms

    if (typeof num === 'string') {
        num = num.trim()
        if (num === '') return undefined
    }
    else if (typeof num !== 'number') return undefined

    num = Number(num)

    if (!Number.isSafeInteger(num)) return undefined

    return clampRange(num, 1000, 60_000)
}

export const validateBoolean = (val) => {
    if (typeof val === 'boolean') return val
    else if (typeof val === 'string') {
        val = val.trim().toLowerCase()
        if (val === 'true') return true
        if (val === 'false') return false
    }
    else return undefined
}
