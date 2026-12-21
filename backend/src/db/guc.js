import { sql } from "drizzle-orm";

export const currentUserId = sql`nullif(current_setting('app.user_id', true), '')::uuid`

export const withUserId = (userId) =>
    sql`SELECT set_config('app.user_id', ${userId}, true)`
