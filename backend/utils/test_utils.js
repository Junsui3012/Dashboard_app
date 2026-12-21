import { asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { db } from "../src/db/db.js"
import { checks, incidents, monitors, orgs, perms, roles, users } from "../src/db/schema.js"
import { withUserId } from "../src/db/guc.js"

const getRows = async () => {
    return (await db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public';`)).rows
}

export const assertTestDatabase = async () => {
    const curDb = await (await db.execute(sql`SELECT current_database() AS name`)).rows[0].name
    if (!curDb.endsWith('_test')) throw new Error(`Not using test database! using: ${curDb}`)
}

export const arbitrary_org_id = "0968d004-a9d2-4d14-a7e2-cf4d03587282"

export const tables = (await getRows()).reduce((lst, val) => {
    lst.push(val['table_name'])
    return lst
}, [])

export const clearTable = async (table_name) => {
    await withUserId(process.env.USER_ID, async (tx) => {
        return tx.execute(sql`DELETE FROM ${sql.identifier(table_name)}`)
    })
}

export const truncateTable = async (table_name, { cascade = true } = {}) => {
    await assertTestDatabase()
    await db.execute(sql`TRUNCATE TABLE ${sql.identifier(table_name)} ${sql.raw(cascade ? 'CASCADE' : '')}`)
}

export const truncateTables = async () => {
    await assertTestDatabase()
    await Promise.allSettled([
        db.execute(sql`TRUNCATE TABLE ${users} CASCADE`),
        db.execute(sql`TRUNCATE TABLE ${orgs} CASCADE`),
        db.execute(sql`TRUNCATE TABLE ${roles} CASCADE`),
        db.execute(sql`TRUNCATE TABLE ${perms} CASCADE`),
    ])
}

export const getChecks = async () => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.select().from(checks)
    })
}

export const getChecksFor = async (monitor_id) => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.select().from(checks).where(eq(checks.monitorId, monitor_id))
    })
}

export const alignChecksNow = async () => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        await assertTestDatabase()
        await tx.update(monitors).set({ nextCheckAt: sql`now()` })
    })
}

export const clearMonitors = async () => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.delete(monitors).returning()
    })
}

export const deleteMonitor = async (id) => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return (await tx.delete(monitors).where(eq(monitors.id, id)).returning())[0]
    })
}

export const insertMonitors = async (...vals) => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.insert(monitors).values([...vals]).returning()
    })
}

export const getMonitors = async () => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.select().from(monitors)
    })
}

export const getMonitor = async (id) => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return (await tx.select().from(monitors).where(eq(monitors.id, id)))[0]
    })
}

export const insertChecks_test = async (rows) => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.insert(checks).values(rows).returning()
    })
}

export const getOpenIncidents = async () => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.select().from(incidents).where(isNull(incidents.endedAt))
    })
}

export const getClosedIncidents = async () => {
    return await withUserId(process.env.USER_ID, async (tx) => {
        return tx.select().from(incidents).where(isNotNull(incidents.endedAt))
    })
}
