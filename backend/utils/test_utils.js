import { eq, sql } from "drizzle-orm"
import { db } from "../src/db/db.js"
import { monitors } from "../src/db/schema.js"

const getRows = async () => {
    return (await db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public';`)).rows
}

export const arbitrary_org_id = "0968d004-a9d2-4d14-a7e2-cf4d03587282"

export const tables = (await getRows()).reduce((lst, val) => {
    lst.push(val['table_name'])
    return lst
}, [])

export const clearTable = async (table_name) => {
    await db.execute(sql`DELETE FROM ${sql.identifier(table_name)};`)
}

export const clearMonitors = async () => {
    return await db.delete(monitors).returning()
}

export const deleteMonitor = async (id) => {
    return (await db.delete(monitors).where(eq(monitors.id, id)).returning())[0]
}

export const insertMonitors = async (...vals) => {
    return await db.insert(monitors).values([...vals]).returning()
}

export const getMonitors = async () => {
    return await db.select().from(monitors)
}

export const getMonitor = async (id) => {
    return (await db.select().from(monitors).where(eq(monitors.id, id)))[0]
}
