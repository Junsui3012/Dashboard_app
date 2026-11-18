import { classifiers, createErrorMessageObject, getChain, stripParams } from "../utils/errors.js"
import { cout, cerr, errObj } from "../utils/logger.js"

// explore the .cause chain of the database query error until code is received or limit is hit
// const getError = (err) => {
//     for (let i = 0; i < 5 && err; i++) {
//         if (typeof err.code === 'string' && /^[0-9A-Z]{5}/.test(err.code)) return err
//         err = err.cause
//     }
//     return err
// }

export const errorHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error) // in case request fails after sending an http response

    const original = error instanceof Error
        ? error
        : new Error(typeof error === 'string' ? error : "Non-error thrown", { cause: error })

    let normalized = createErrorMessageObject({ source: original })
    for (const classify of classifiers) {
        const newError = classify(original)
        if (newError) {
            normalized = newError
            break
        }
    }

    // previous implementation
    // if (err) {
    //     switch (err.code) {
    //         case "23505": // unique violation
    //             statusCode = 409
    //             message = `Record already exists!`
    //             break

    //         case "23503": // foreign key violation
    //             statusCode = 409
    //             message = `Selected record could not be found or is already in use!`
    //             break

    //         case "23502": // not null violation
    //             statusCode = 400
    //             message = `All required values not provided!`
    //             break

    //         case "23514": // check violation
    //             statusCode = 422
    //             message = `Semantically invalid values given!`
    //             break

    //         case "22P02": // invalid text representation (bad uuid/int)
    //             statusCode = 400
    //             message = `Invalid input!`
    //             break

    //         case "40P01": // deadlock detected
    //             statusCode = 503
    //             message = "Please retry!"
    //             break

    //         case "ECONNREFUSED": // connection refused/database down
    //             statusCode = 500
    //             break

    //         default:
    //             break
    //     }
    // }
    // cout(JSON.stringify(normalized))

    // logs the details to the console for developer

    const src = normalized.source ?? original
    cerr(JSON.stringify({
        method: req.method,
        url: req.originalUrl,
        status: normalized.status,
        code: normalized.code,
        errorName: original.name,
        errorMessage: stripParams(original.message),
        details: normalized.details,
        ...(src !== original && { causeName: src.name, causeMessage: stripParams(src.message) }),
        ...(src.code !== undefined && { sourceCode: src.code }),
        ...(src.detail && { pgDetails: src.detail }),
        ...(src.constraint && { pgConstraint: src.constraint }),
        chain: getChain(original),
        ...(normalized.status >= 500 && { stack: original.stack?.replace(original.message, () => stripParams(original.message)) }),
    }, null, 2))
    return res.status(normalized.status).json(errObj(`${normalized.code}: ${normalized.message}`))
}
