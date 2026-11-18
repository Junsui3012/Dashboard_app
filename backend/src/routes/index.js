import express from "express"
import monitorRouter from "./monitors.routes.js"

const backendRouter = express.Router()

backendRouter.use("/monitors", monitorRouter)

export default backendRouter
