import { Hono } from 'hono'

import { authMode, privateJson } from '../auth'
import { now, streakFrom } from '../db'
import type { AppContext } from '../env'
import { clearUser, seedUser } from '../seed'
import type { Me } from '../../shared/types'
import { aiMode, aiModel } from '../ai'

export const account = new Hono<AppContext>()

async function sessionDays(db: D1Database, owner: string): Promise<Set<string>> {
  const rows = await db.prepare(`SELECT DISTINCT date(created_at / 1000, 'unixepoch') AS day FROM study_sessions WHERE owner_sub = ?`).bind(owner).all<{ day: string }>()
  return new Set(rows.results.map((r) => r.day))
}

account.get('/me', async (c) => {
  const user = c.get('user')
  const db = c.get('db')
  let row = await db.prepare(`SELECT seeded_at FROM users WHERE owner_sub = ?`).bind(user.sub).first<{ seeded_at: number | null }>()
  if (!row) {
    await db.prepare(`INSERT INTO users (owner_sub, created_at) VALUES (?, ?)`).bind(user.sub, now()).run()
    row = { seeded_at: null }
  }
  // A dedicated seed marker (not the user row) keeps existing local databases
  // furnished when the app changes underneath them.
  const seeded = await db.prepare(`SELECT version FROM seeds WHERE owner_sub = ?`).bind(user.sub).first<{ version: number }>()
  if (!seeded) {
    await seedUser(db, user.sub)
    row = { seeded_at: now() }
  }
  const body: Me = {
    user: { sub: user.sub, name: user.name, email: user.email, picture: user.picture },
    streak: streakFrom(await sessionDays(db, user.sub)).current,
    seeded: Boolean(row.seeded_at),
    capabilities: {
      database: true,
      files: Boolean(c.env.FILES),
      auth: authMode(c.env, c.req.raw) === 'freebuff' ? 'freebuff' : 'development',
      ai: { mode: aiMode(c.env), model: aiModel(c.env) },
    },
  }
  return privateJson(c, body)
})

account.post('/account/reset', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await clearUser(db, owner)
  await seedUser(db, owner)
  return privateJson(c, { ok: true })
})

account.delete('/account/data', async (c) => {
  await clearUser(c.get('db'), c.get('user').sub)
  return privateJson(c, { ok: true })
})
