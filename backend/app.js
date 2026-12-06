import express from "express"
import reqLogger from "./middlewares/request_logger.js"
import { db } from "./src/db/db.js"
import { sql } from "drizzle-orm"
import { errorHandler } from "./middlewares/error_handler.js"
import backendRouter from "./src/routes/index.js"
import { unknownEndpoint } from "./middlewares/unknown_endpoint.js"
import { AppError } from "./utils/errors.js"

const app = express()

app.use(express.json())
app.use(reqLogger)

app.get("/", (req, res) => {
    return res.send("<h1>Hello World</h1>")
})

app.get("/db_health", async (req, res, next) => {
    const result = await db.execute(sql`SELECT 1;`)
    if (result.rows[0]['?column?'] !== 1) {
        const err = new AppError("failed to connect to database")
        err.message = "failed to connect to database"
        return next(err)
    }
    return res.json({ status: "ok" })
})

app.get("/temp", async (req, res) => {
    return res.json((await db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public';`)).rows)
})

app.use("/api", backendRouter)

app.use(unknownEndpoint)
app.use(errorHandler)

export default app
