import { DATABASE_URL, WORKER_DATABASE_URL } from "../../config/env_vars.js"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"
import { cout } from "../../utils/logger.js"
// import { sql } from "drizzle-orm"

if (!DATABASE_URL) throw new Error("Database URL not configured")

const pool = new Pool({
    connectionString: DATABASE_URL,
    connectionTimeoutMillis: 2000,
})
pool.on('error', (err) => {
    cout(`${new Date().toISOString()} : DB request failed : ${err.message}`)
})

export const db = drizzle(pool)

const workerPool = new Pool({
    connectionString: WORKER_DATABASE_URL,
    connectionTimeoutMillis: 2000,
    max: 2,
})
workerPool.on('error', (err) => {
    cout(`${new Date().toISOString()} : DB request failed : ${err.message}`)
})

export const workerDb = drizzle(workerPool)

// pool.query("SELECT 1;")
//     .then((res) => { console.log(`Database connected success: ${JSON.stringify(res.rows)}`) })
//     .catch((err) => { console.log(`Database connection failed: ${err.message}`) })
// db.execute(sql`SELECT 1`)
//     .then((res) => { console.log(`Database connected success: ${JSON.stringify(res.rows)}`) })
//     .catch((err) => { console.log(`Database connection failed: ${err.message}`) })
