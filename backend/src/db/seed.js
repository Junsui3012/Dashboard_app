import { db } from "./db.js"
import { orgs, perms, roles } from "./schema.js"
import { cout } from "../../utils/logger.js"

export async function initial_seeding() {
    await db.insert(orgs).values([
        { id: process.env.ORG_ID, name: "First Org", },
    ])

    await db.insert(roles).values([
        { name: "admin", },
        { name: "editor", },
        { name: "viewer", },
    ])
        .onConflictDoNothing({ target: roles.name })

    await db.insert(perms).values([
        { action: "grant", },
        { action: "revoke", },
        { action: "insert", },
        { action: "update", },
        { action: "delete", },
        { action: "read", },
    ])
        .onConflictDoNothing({ target: perms.action })

    cout("Inserted primary values in db")
    await db.$client.end()
}

// initial_seeding()
