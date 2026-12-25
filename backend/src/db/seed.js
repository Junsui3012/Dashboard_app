import { db } from "./db.js"
import { membership, monitors, orgs, perms, roles, users } from "./schema.js"
import { cout } from "../../utils/logger.js"
import { ENV_TYPE } from "../../config/env_vars.js"
import { arbitrary_org_id } from "../../utils/test_utils.js"

const org_id = process.env.ORG_ID
const user_id = process.env.USER_ID
const admin_id = process.env.ADMIN_ID

export async function initial_seeding() {
    await db.insert(roles)
        .values([
            { id: admin_id, name: "admin", },
            { name: "editor", },
            { name: "viewer", },
        ])
        .onConflictDoNothing({ target: roles.name })

    await db.insert(perms)
        .values([
            { action: "grant", },
            { action: "revoke", },
            { action: "insert", },
            { action: "update", },
            { action: "delete", },
            { action: "read", },
        ])
        .onConflictDoNothing({ target: perms.action })

    await db.insert(orgs)
        .values([
            { id: org_id, name: "First Org", },
        ])

    await db.insert(users)
        .values([
            {
                id: process.env.USER_ID,
                email: 'example@gmail.com',
                name: 'temp',
                passwordHash: '12345',
            }
        ])

    await db.insert(membership)
        .values({
            orgId: org_id,
            userId: user_id,
            roleId: admin_id,
        })

    if (ENV_TYPE === 'test') {
        await db.insert(orgs)
            .values([
                { id: arbitrary_org_id, name: "Arbitrary Org", },
            ])

        await db.insert(membership)
            .values({
                orgId: arbitrary_org_id,
                userId: user_id,
                roleId: admin_id,
            })
    }

    cout("Inserted primary values in db")
}

export async function monitors_seeding() {
    await db.insert(monitors)
        .values([
            { orgId: org_id, url: 'https://google.com' },
            { orgId: org_id, url: 'https://youtube.com', disabled: true },
            { orgId: org_id, url: 'https://badssl.com', intervalSec: 300 },
            { orgId: org_id, url: 'https://www.speedtest.net', timeoutMs: 20000 },
            { orgId: org_id, url: 'https://httpbin.org/status/400', timeoutMs: 30000, intervalSec: 300, strictSuccess: true },
            { orgId: org_id, url: 'https://httpbin.org/status/500', strictSuccess: false },
        ])

    if (ENV_TYPE === 'test') {
        await db.insert(monitors)
            .values([
                { orgId: arbitrary_org_id, url: 'https://nonexistent.example.invalid', intervalSec: 200 },
                { orgId: arbitrary_org_id, url: 'https://httpbin.org/status/400' },
                { orgId: arbitrary_org_id, url: 'https://httpbin.org/status/500', strictSuccess: true },
            ])
    }
}
