import { DatabaseError } from "pg"

// class for thrown errors in code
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

// returns the object to be sent to the client. should contain only normalized messages
export const createErrorMessageObject = ({ status, code, message, details, expose, source }) => {
    return {
        status: status ?? 500,
        code: code ?? "SERVER_ERROR",
        message: message ?? "Internal error",
        details: expose ? details : undefined,
        source,
    }
}

// removes the params from the string. Required so that user's sensitive data doesn't get logged
export const stripParams = (message) => String(message ?? "").split('\nparams:')[0]

// returns the trail of the cause and errors, since many errors are caused by another, that by another and so on, we need to know which error comes from where so that we can reach the root cause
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

// checks if an error falls in this category or not
const isInternalError = (err) => err instanceof AppError
const isPgError = (err) => err instanceof DatabaseError
const isHttpError = (err) => Number.isInteger(err.status) || Number.isInteger(err.statusCode)

// mappings of database error codes to their respective message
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
    // row level security violation
    '42501': { status: 403, code: 'FORBIDDEN', message: 'You do not have access to this resource' },
    // query timeout
    '57014': { status: 504, code: 'QUERY_TIMEOUT', message: 'Request timeout' },
    // too many connections
    '53300': { status: 503, code: 'DB_BUSY', message: 'Service busy, try again later' },
}

// explores the cause chain of an error object and finds the deepest, first cause point of error
const findErrorInChain = (error, maxDepth = 10) => {
    for (let i = 0; error && i < maxDepth; i++) {
        if (isPgError(error)) return error
        error = error.cause
    }
    return null
}

// logic to return the error message object when the error is classified as an internal thrown error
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

// logic to return the error message object when the error is classified as a database thrown error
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
    else if (error.code === '42501' && !(/row-level security/i.test(error.message ?? ''))) return createErrorMessageObject({
        status: 500,
        code: "INTERNAL_ERROR",
        message: "DB permission denied: missing grant?",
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

// logic to return the error message object when the error is classified as an http thrown error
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

// exporting the list of classifiers
export const classifiers = [
    classifyAsInternalError,
    classifyAsPostgresError,
    classifyAsHttpError,
]
