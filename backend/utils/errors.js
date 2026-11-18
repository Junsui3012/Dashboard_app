import { DatabaseError } from "pg"

export class AppError extends Error {
    constructor(message, { status = 500, code = "SERVER_ERROR", details, source, expose } = {}) {
        super(message, { cause: source })
        this.name = "AppError"
        this.status = status
        this.code = code
        this.details = details
        this.expose = expose ?? status < 500
    }
}

export const createErrorMessageObject = ({ status, code, message, details, expose, source }) => {
    return {
        status: status ?? 500,
        code: code ?? "SERVER_ERROR",
        message: message ?? "Internal error",
        details: expose ? details : undefined,
        source,
    }
}

export const stripParams = (message) => String(message ?? "").split('\nparams:')[0]

export const getChain = (err, maxDepth = 10) => {
    const chain = []
    const seen = new Set()

    while (err && chain.length < maxDepth && !seen.has(err)) {
        seen.add(err)
        chain.push({
            name: err.name,
            message: stripParams(err.message ?? err),
            code: err.code,
        })
        err = err.cause
    }
    return chain
}

const isInternalError = (err) => err instanceof AppError
const isPgError = (err) => err instanceof DatabaseError
const isHttpError = (err) => Number.isInteger(err.status) || Number.isInteger(err.statusCode)

const pg_error_mapping = {
    // foreign key violation
    '23503': { status: 409, code: 'FOREIGN_KEY_VIOLATION', message: 'Referenced source conflict' },
    // unique violation
    '23505': { status: 409, code: 'UNIQUE_VIOLATION', message: 'Resource already exists' },
    // not null violation
    '23502': { status: 400, code: 'NOT_NULL_VIOLATION', message: 'Missing required field' },
    // check violation
    '23514': { status: 400, code: 'CHECK_VIOLATION', message: 'Invalid value' },
    // invalid text representation (bad uuid/int)
    '22P02': { status: 400, code: 'INVALID_INPUT', message: 'Invalid value format' },
    // serialization error
    '40001': { status: 503, code: 'SERIALIZATION_FAILURE', message: 'Please retry' },
    // deadlock error
    '40P01': { status: 503, code: 'DEADLOCK', message: 'Please retry' },
    // query timeout
    '57014': { status: 504, code: 'QUERY_TIMEOUT', message: 'Request timeout' },
    // too many connections
    '53300': { status: 503, code: 'DB_BUSY', message: 'Service busy, try again later' },
}

const findErrorInChain = (error, maxDepth = 10) => {
    for (let i = 0; error && i < maxDepth; i++) {
        if (isPgError(error)) return error
        error = error.cause
    }
    return null
}

const classifyAsInternalError = (error) => {
    if (!isInternalError(error)) return null
    return createErrorMessageObject({
        status: error.status,
        code: error.code,
        message: error.expose ? error.message : "Internal error",
        details: error.details,
        expose: error.expose,
        source: error,
    })
}

const classifyAsPostgresError = (error) => {
    error = findErrorInChain(error)
    if (!isPgError(error)) return null
    if (error.code?.startsWith("08")) return createErrorMessageObject({
        status: 503,
        code: "DB_UNAVAILABLE",
        message: "Service unavailable",
        details: undefined,
        expose: false,
        source: error,
    })
    const m = pg_error_mapping[error.code]
    return createErrorMessageObject({
        status: m?.status ?? 500,
        code: m?.code ?? "DB_ERROR",
        message: m?.message ?? "Internal error",
        details: m && error.constraint ? { constraint: error.constraint } : undefined,
        expose: m?.status < 500,
        source: error,
    })
}

const classifyAsHttpError = (error) => {
    if (!isHttpError(error)) return null
    const status = error.status ?? error.statusCode
    if (!(status >= 400 && status < 600)) return null
    const expose = status < 500
    return createErrorMessageObject({
        status,
        code: error.type?.toUpperCase().replace(/\./g, "_") ?? "HTTP_ERROR",
        message: expose ? error.message : "Request error",
        expose: expose,
        source: error,
    })
}

export const classifiers = [
    classifyAsInternalError,
    classifyAsPostgresError,
    classifyAsHttpError,
]
