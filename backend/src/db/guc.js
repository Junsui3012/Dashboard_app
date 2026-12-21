import { sql } from "drizzle-orm";
import { db } from "./db.js";

export const currentUserId = sql`nullif(current_setting('app.user_id', true), '')::uuid`

export const setUserId = (userId, tx = db) =>
    tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`)

export const withUserId = async (userId, queryFn) =>
    await db.transaction(async (tx) => {
        await setUserId(userId, tx)
        return queryFn(tx)
    })
