import express from "express"
import { errObj } from "../utils/logger.js"

export const orgIdHandler = async (req, res, next) => {
    const orgId = process.env.ORG_ID
    if (!orgId) return res.status(403).json(errObj(`Action denied!`))
    res.locals.orgId = orgId
    next()
}

export const bodyUrlChecker = async (req, res, next) => {
    const body = req.body

    if (!body?.url) return res.status(400).json(errObj(`Invalid input!`))
    next()
}
