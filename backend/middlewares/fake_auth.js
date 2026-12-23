import { AppError } from "../utils/errors.js"

export const fakeAuth = (req, res, next) => {
    const id = req.header('x-test-user-id')
    if (!id) throw new AppError('Missing user.', { status: 401, code: 'UNAUTHENTICATED' })
    req.user = { id }
    next()
}
