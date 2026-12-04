import { AppError } from "../../utils/errors.js"
import { validateUrl } from "../../utils/validators.js"

const ERR_CODE_TO_TYPE = {
    ENOTFOUND: "dns_failure",
    EAI_AGAIN: "dns_failure",
    EAI_FAIL: "dns_failure",
    ECONNREFUSED: "connection_refused",
    ETIMEDOUT: "timeout",
    UND_ERR_CONNECT_TIMEOUT: "timeout",
    UND_ERR_HEADERS_TIMEOUT: "timeout",
    UND_ERR_BODY_TIMEOUT: "timeout",
}
const priority = { "connection_refused": 0, "timeout": 1, "dns_failure": 2, "other": 3 }

const extractErrors = (cause) => {
    if (!cause.errors) return [{ code: cause.code, message: cause.message }]
    let codes_messages = []
    cause.errors.forEach((err) => {
        codes_messages.push({ code: err.code, message: err.message })
    })
    if (codes_messages.length === 0) return [{ code: cause.code, message: cause.message }]
    return codes_messages
}

const discardBody = async (respose) => {
    try {
        await respose.body?.cancel()
    }
    catch {
        // ignore: the status has already arrived
    }
}

export const probe = async ({ url, timeoutMs = 10000, strictSuccess = false }) => {
    try {
        url = validateUrl(url)
    }
    catch (err) {
        throw new AppError('Provided Invalid URL to probe', { status: 400, code: "INVALID_INPUT" })
    }
    const startedAt = new Date()
    const started = performance.now()
    try {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(timeoutMs), // Timeout after defined ms
            redirect: "follow", // Allows any redirects from this url to any other url
        })

        const latency = Math.round(performance.now() - started)

        await discardBody(response) // Skips waiting for the body object

        const isUp = strictSuccess ? response.ok : response.status < 500
        if (isUp) return {
            status: "ok",
            startedAt,
            latency,
            httpStatus: response.status,
            httpStatusMessage: response.statusText,
        }
        return {
            status: "bad",
            startedAt,
            latency,
            errorType: "http_error",
            errorCode: `HTTP_${(response.status / 100) | 0}XX`,
            httpStatus: response.status,
            httpStatusMessage: response.statusText,
            errorMessage: `Server responded with ${response.status} ${response.statusText}`,
        }
    }
    catch (err) {
        const latency = Math.round(performance.now() - started)
        const src = err.cause ?? err
        const detail = extractErrors(src)
        let errorMessage = src.message || detail[0].message
        let errorType = "other"
        let errorCode = src.code ?? detail[0].code ?? null

        for (const entry of detail) {
            const type = ERR_CODE_TO_TYPE[entry.code]
            if (type && priority[type] < priority[errorType]) {
                errorType = type
                errorCode = entry.code
                errorMessage = entry.message
            }
        }

        if (err.name === "TimeoutError") {
            errorCode = "TIMEOUT"
            errorType = "timeout"
        }

        return {
            status: "bad",
            startedAt,
            latency,
            errorType,
            errorCode,
            errorMessage,
            detail,
            // cause: src ?? err,
        }
    }
}
