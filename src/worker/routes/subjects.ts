import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, mapSection, mapSubject, mapUnit, now, SECTION_SELECT, SUBJECT_SELECT, SUBJECT_SELECT as SUBJECT_FOR, UNIT_SELECT } from '../db'
import type { AppContext } from '../env'
import { daysUntil } from '../scheduler'

export const subjects = new Hono<AppContext>()

const asDate = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value) {
    const parsed = new Date(`${value}T09:00:00`).getTime()
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

subjects.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db.prepare(`${SUBJECT_SELECT} WHERE s.owner_sub = ? ORDER BY COALESCE(s.exam_date, 9999999999999) ASC, s.updated_at DESC`).bind(now(), owner).all()
  return privateJson(c, { items: (rows.results as Record<string, unknown>[]).map(mapSubject) })
})

subjects.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ name?: string; description?: string; examGoal?: string; examDate?: string | number | null }>()
  const name = (input.name ?? '').trim().slice(0, 80)
  if (!name) return c.json({ error: 'Podaj nazwę przedmiotu.' }, 400)
  const subjectId = id()
  const t = now()
  const hue = Math.floor(Math.random() * 360)
  await db
    .prepare(`INSERT INTO subjects (id, owner_sub, name, description, hue, exam_goal, exam_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(subjectId, owner, name, input.description?.trim().slice(0, 300) || null, hue, input.examGoal?.trim().slice(0, 200) || null, asDate(input.examDate), t, t)
    .run()
  const row = await db.prepare(`${SUBJECT_FOR} WHERE s.owner_sub = ? AND s.id = ?`).bind(now(), owner, subjectId).first()
  return privateJson(c, { subject: mapSubject(row as Record<string, unknown>) }, 201)
})

subjects.get('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const subjectId = c.req.param('id')
  const [subjectRows, sectionRows] = await db.batch([
    db.prepare(`${SUBJECT_SELECT} WHERE s.owner_sub = ? AND s.id = ?`).bind(now(), owner, subjectId),
    db.prepare(`${SECTION_SELECT} WHERE s.owner_sub = ? AND s.subject_id = ? ORDER BY s.created_at ASC`).bind(now(), owner, subjectId),
  ])
  const subjectRow = subjectRows.results[0] as Record<string, unknown> | undefined
  if (!subjectRow) return c.json({ error: 'Nie znaleziono przedmiotu.' }, 404)
  const subject = mapSubject(subjectRow)
  return privateJson(c, {
    subject,
    sections: (sectionRows.results as Record<string, unknown>[]).map(mapSection),
    examDaysLeft: daysUntil(subject.examDate),
  })
})

subjects.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const subjectId = c.req.param('id')
  const input = await c.req.json<{ name?: string; description?: string | null; examGoal?: string | null; examDate?: string | number | null }>()
  const existing = await db.prepare(`SELECT * FROM subjects WHERE owner_sub = ? AND id = ?`).bind(owner, subjectId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'Nie znaleziono przedmiotu.' }, 404)
  const name = (input.name ?? (existing.name as string)).trim().slice(0, 80)
  if (!name) return c.json({ error: 'Podaj nazwę przedmiotu.' }, 400)
  const examDate = input.examDate === undefined ? (existing.exam_date as number | null) : asDate(input.examDate)
  await db
    .prepare(`UPDATE subjects SET name = ?, description = ?, exam_goal = ?, exam_date = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      name,
      input.description === undefined ? (existing.description as string | null) : input.description?.trim().slice(0, 300) || null,
      input.examGoal === undefined ? (existing.exam_goal as string | null) : input.examGoal?.trim().slice(0, 200) || null,
      examDate,
      now(),
      owner,
      subjectId,
    )
    .run()
  return privateJson(c, { ok: true })
})

subjects.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const subjectId = c.req.param('id')
  const existing = await db.prepare(`SELECT id FROM subjects WHERE owner_sub = ? AND id = ?`).bind(owner, subjectId).first()
  if (!existing) return c.json({ error: 'Nie znaleziono przedmiotu.' }, 404)
  await db.batch([
    db.prepare(`DELETE FROM attempts WHERE owner_sub = ? AND section_id IN (SELECT id FROM sections WHERE subject_id = ? AND owner_sub = ?)`).bind(owner, subjectId, owner),
    db.prepare(`DELETE FROM study_sessions WHERE owner_sub = ? AND section_id IN (SELECT id FROM sections WHERE subject_id = ? AND owner_sub = ?)`).bind(owner, subjectId, owner),
    db.prepare(`DELETE FROM review_states WHERE owner_sub = ? AND section_id IN (SELECT id FROM sections WHERE subject_id = ? AND owner_sub = ?)`).bind(owner, subjectId, owner),
    db.prepare(`DELETE FROM units WHERE owner_sub = ? AND section_id IN (SELECT id FROM sections WHERE subject_id = ? AND owner_sub = ?)`).bind(owner, subjectId, owner),
    db.prepare(`DELETE FROM materials WHERE owner_sub = ? AND section_id IN (SELECT id FROM sections WHERE subject_id = ? AND owner_sub = ?)`).bind(owner, subjectId, owner),
    db.prepare(`DELETE FROM sections WHERE owner_sub = ? AND subject_id = ?`).bind(owner, subjectId),
    db.prepare(`DELETE FROM subjects WHERE owner_sub = ? AND id = ?`).bind(owner, subjectId),
  ])
  return privateJson(c, { ok: true })
})

subjects.post('/:id/sections', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const subjectId = c.req.param('id')
  const subject = await db.prepare(`SELECT id FROM subjects WHERE owner_sub = ? AND id = ?`).bind(owner, subjectId).first()
  if (!subject) return c.json({ error: 'Nie znaleziono przedmiotu.' }, 404)
  const input = await c.req.json<{ name?: string; description?: string; examGoal?: string; examDate?: string | number | null }>()
  const name = (input.name ?? '').trim().slice(0, 100)
  if (!name) return c.json({ error: 'Podaj nazwę działu.' }, 400)
  const sectionId = id()
  const t = now()
  await db
    .prepare(`INSERT INTO sections (id, owner_sub, subject_id, name, description, exam_goal, exam_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(sectionId, owner, subjectId, name, input.description?.trim().slice(0, 400) || null, input.examGoal?.trim().slice(0, 200) || null, asDate(input.examDate), t, t)
    .run()
  await db.prepare(`UPDATE subjects SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, subjectId).run()
  const row = await db.prepare(`${SECTION_SELECT} WHERE s.owner_sub = ? AND s.id = ?`).bind(now(), owner, sectionId).first()
  return privateJson(c, { section: mapSection(row as Record<string, unknown>) }, 201)
})

/** All approved units of a subject, prioritised — used by "study this subject". */
subjects.get('/:id/queue', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const subjectId = c.req.param('id')
  const subject = await db.prepare(`SELECT id FROM subjects WHERE owner_sub = ? AND id = ?`).bind(owner, subjectId).first()
  if (!subject) return c.json({ error: 'Nie znaleziono przedmiotu.' }, 404)
  const rows = await db
    .prepare(
      `${UNIT_SELECT} JOIN sections sec ON sec.id = u.section_id LEFT JOIN subjects sub ON sub.id = sec.subject_id WHERE u.owner_sub = ? AND sec.subject_id = ? AND u.status = 'approved' LIMIT 500`,
    )
    .bind(owner, subjectId)
    .all<Record<string, unknown>>()
  const units = rows.results.map((row) => mapUnit(row, null)).sort((a, b) => b.priority - a.priority)
  return privateJson(c, { units: units.slice(0, 30) })
})
