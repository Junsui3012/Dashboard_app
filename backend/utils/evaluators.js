import { asc, desc, sql } from "drizzle-orm"
import { db } from "../src/db/db.js"
import { checks } from "../src/db/schema.js"

export const getCheckLags = async () => {
    return await db.select({
        monitorId: checks.monitorId,
        checkedAt: checks.checkedAt,
        gap: sql`${checks.checkedAt} - lag(${checks.checkedAt}) OVER (PARTITION BY ${checks.monitorId} ORDER BY ${checks.checkedAt})`
    }).from(checks).orderBy(asc(checks.monitorId), desc(checks.checkedAt))
}
