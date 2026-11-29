import { Hono } from 'hono'

import { privateJson } from '../auth'
import { mapSection, mapUnit, SECTION_SELECT, SUBJECT_SELECT, mapSubject, id, now, UNIT_SELECT } from '../db'
import type { AppContext } from '../env'
import type { KnowledgeUnit, StudyMode } from '../../shared/types'
import { modeFor } from '../scheduler'
import { AiError, extractUnits } from '../ai'

export const sections = new Hono<AppContext>()

const MAX_MATERIAL = 30_000

sections.get('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const [sectionRows, subjectRows, unitRows, materialRows, attemptRows] = await db.batch([
    db.prepare(`${SECTION_SELECT} WHERE s.owner_sub = ? AND s.id = ?`).bind(now(), owner, sectionId),
    db.prepare(`${SUBJECT_SELECT} WHERE s.owner_sub = ? AND s.id = (SELECT subject_id FROM sections WHERE id = ? AND owner_sub = ?)`).bind(now(), owner, sectionId, owner),
    db.prepare(`${UNIT_SELECT} WHERE u.owner_sub = ? AND u.section_id = ? ORDER BY u.created_at ASC`).bind(owner, sectionId),
    db.prepare(`SELECT id, title, source_type, content, created_at FROM materials WHERE owner_sub = ? AND section_id = ? ORDER BY created_at DESC LIMIT 20`).bind(owner, sectionId),
    db
      .prepare(
        `SELECT a.*, u.title AS unit_title FROM attempts a LEFT JOIN units u ON u.id = a.unit_id WHERE a.owner_sub = ? AND a.section_id = ? ORDER BY a.created_at DESC LIMIT 12`,
      )
      .bind(owner, sectionId),
  ])
  const sectionRow = sectionRows.results[0] as Record<string, unknown> | undefined
  const subjectRow = subjectRows.results[0] as Record<string, unknown> | undefined
  if (!sectionRow || !subjectRow) return c.json({ error: 'Nie znaleziono działu.' }, 404)
  const section = mapSection(sectionRow)
  const subject = mapSubject(subjectRow)
  const examDate = section.examDate ?? subject.examDate
  return privateJson(c, {
    section: { ...section, subjectName: subject.name, subjectHue: subject.hue },
    units: (unitRows.results as Record<string, unknown>[]).map((row) => mapUnit(row, examDate)),
    materials: (materialRows.results as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      title: row.title as string,
      sourceType: row.source_type as 'text' | 'image',
      chars: String(row.content ?? '').length,
      createdAt: Number(row.created_at),
    })),
    attempts: (attemptRows.results as Record<string, unknown>[]).map(mapAttempt),
  })
})

sections.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const input = await c.req.json<{ name?: string; description?: string | null; examGoal?: string | null; examDate?: number | null }>()
  const existing = await db.prepare(`SELECT * FROM sections WHERE owner_sub = ? AND id = ?`).bind(owner, sectionId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'Nie znaleziono działu.' }, 404)
  const name = (input.name ?? (existing.name as string)).trim().slice(0, 100)
  if (!name) return c.json({ error: 'Podaj nazwę działu.' }, 400)
  await db
    .prepare(`UPDATE sections SET name = ?, description = ?, exam_goal = ?, exam_date = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      name,
      input.description === undefined ? (existing.description as string | null) : input.description?.trim().slice(0, 400) || null,
      input.examGoal === undefined ? (existing.exam_goal as string | null) : input.examGoal?.trim().slice(0, 200) || null,
      input.examDate === undefined ? (existing.exam_date as number | null) : input.examDate,
      now(),
      owner,
      sectionId,
    )
    .run()
  await db.prepare(`UPDATE subjects SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(now(), owner, existing.subject_id as string).run()
  return privateJson(c, { ok: true })
})

sections.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const existing = await db.prepare(`SELECT subject_id FROM sections WHERE owner_sub = ? AND id = ?`).bind(owner, sectionId).first<{ subject_id: string }>()
  if (!existing) return c.json({ error: 'Nie znaleziono działu.' }, 404)
  await db.batch([
    db.prepare(`DELETE FROM attempts WHERE owner_sub = ? AND section_id = ?`).bind(owner, sectionId),
    db.prepare(`DELETE FROM study_sessions WHERE owner_sub = ? AND section_id = ?`).bind(owner, sectionId),
    db.prepare(`DELETE FROM review_states WHERE owner_sub = ? AND section_id = ?`).bind(owner, sectionId),
    db.prepare(`DELETE FROM units WHERE owner_sub = ? AND section_id = ?`).bind(owner, sectionId),
    db.prepare(`DELETE FROM materials WHERE owner_sub = ? AND section_id = ?`).bind(owner, sectionId),
    db.prepare(`DELETE FROM sections WHERE owner_sub = ? AND id = ?`).bind(owner, sectionId),
    db.prepare(`UPDATE subjects SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(now(), owner, existing.subject_id),
  ])
  return privateJson(c, { ok: true })
})

// Import notes: the AI proposes atomic concepts, which land as drafts until the
// learner approves them. Nothing enters the review queue automatically.
sections.post('/:id/import', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const input = await c.req.json<{ text?: string; title?: string; sourceType?: 'text' | 'image' }>()
  const text = (input.text ?? '').trim()
  if (text.length < 30) return c.json({ error: 'Wklej co najmniej kilka zdań materiału.' }, 400)
  if (text.length > MAX_MATERIAL) return c.json({ error: `Materiał jest zbyt długi (limit ${MAX_MATERIAL} znaków).` }, 400)
  const section = await db.prepare(`SELECT id, name FROM sections WHERE owner_sub = ? AND id = ?`).bind(owner, sectionId).first<{ id: string; name: string }>()
  if (!section) return c.json({ error: 'Nie znaleziono działu.' }, 404)

  let result
  try {
    result = await extractUnits(c.env, text)
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.message, code: 'ai_error' }, error.status as 502)
    throw error
  }

  const t = now()
  const statements: D1PreparedStatement[] = [
    db
      .prepare(`INSERT INTO materials (id, owner_sub, section_id, title, source_type, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id(), owner, sectionId, (input.title || `Materiał ${new Date(t).toLocaleDateString('pl-PL')}`).slice(0, 160), input.sourceType === 'image' ? 'image' : 'text', text, t),
  ]
  for (const unit of result.units) {
    const unitId = id()
    statements.push(
      db
        .prepare(
          `INSERT INTO units (id, owner_sub, section_id, title, definition, mechanism, example, common_pitfall, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
        )
        .bind(unitId, owner, sectionId, unit.title, unit.definition, unit.mechanism, unit.example, unit.commonPitfall, t, t),
      db
        .prepare(`INSERT INTO review_states (unit_id, owner_sub, section_id, created_at) VALUES (?, ?, ?, ?)`)
        .bind(unitId, owner, sectionId, t),
    )
  }
  statements.push(db.prepare(`UPDATE sections SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, sectionId))
  statements.push(db.prepare(`UPDATE subjects SET updated_at = ? WHERE owner_sub = ? AND id = (SELECT subject_id FROM sections WHERE id = ? AND owner_sub = ?)`).bind(t, owner, sectionId, owner))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))

  return privateJson(c, { added: result.units.length, mode: result.mode }, 201)
})

sections.post('/:id/units', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const input = await c.req.json<Partial<KnowledgeUnit>>()
  const section = await db.prepare(`SELECT id FROM sections WHERE owner_sub = ? AND id = ?`).bind(owner, sectionId).first()
  if (!section) return c.json({ error: 'Nie znaleziono działu.' }, 404)
  const title = (input.title ?? '').trim().slice(0, 160)
  const definition = (input.definition ?? '').trim().slice(0, 2000)
  if (!title || !definition) return c.json({ error: 'Pojęcie musi mieć nazwę i definicję.' }, 400)
  const unitId = await insertUnit(db, owner, sectionId, {
    title,
    definition,
    mechanism: (input.mechanism ?? '').trim().slice(0, 2000),
    example: (input.example ?? '').trim().slice(0, 2000),
    commonPitfall: (input.commonPitfall ?? '').trim().slice(0, 2000),
    status: input.status === 'draft' ? 'draft' : 'approved',
  })
  return privateJson(c, { id: unitId }, 201)
})

sections.post('/:id/approve', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const input = await c.req.json<{ ids?: string[] }>().catch(() => ({ ids: undefined }))
  const t = now()
  if (input.ids?.length) {
    const ids = [...new Set(input.ids)].slice(0, 200)
    const result = await db
      .prepare(`UPDATE units SET status = 'approved', updated_at = ? WHERE owner_sub = ? AND section_id = ? AND id IN (${ids.map(() => '?').join(',')})`)
      .bind(t, owner, sectionId, ...ids)
      .run()
    return privateJson(c, { approved: result.meta.changes ?? 0 })
  }
  const result = await db.prepare(`UPDATE units SET status = 'approved', updated_at = ? WHERE owner_sub = ? AND section_id = ? AND status = 'draft'`).bind(t, owner, sectionId).run()
  return privateJson(c, { approved: result.meta.changes ?? 0 })
})

sections.get('/:id/queue', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const requested = c.req.query('mode') ?? 'smart'
  const mode = requested === 'flashcard' || requested === 'open' || requested === 'feynman' ? requested : 'smart'
  const limit = Math.min(30, Math.max(1, Number(c.req.query('limit')) || 12))

  const [sectionRows, subjectRows, unitRows] = await db.batch([
    db.prepare(`${SECTION_SELECT} WHERE s.owner_sub = ? AND s.id = ?`).bind(now(), owner, sectionId),
    db.prepare(`${SUBJECT_SELECT} WHERE s.owner_sub = ? AND s.id = (SELECT subject_id FROM sections WHERE id = ? AND owner_sub = ?)`).bind(now(), owner, sectionId, owner),
    db.prepare(`${UNIT_SELECT} WHERE u.owner_sub = ? AND u.section_id = ? AND u.status = 'approved' LIMIT 500`).bind(owner, sectionId),
  ])
  const sectionRow = sectionRows.results[0] as Record<string, unknown> | undefined
  const subjectRow = subjectRows.results[0] as Record<string, unknown> | undefined
  if (!sectionRow || !subjectRow) return c.json({ error: 'Nie znaleziono działu.' }, 404)
  const section = mapSection(sectionRow)
  const subject = mapSubject(subjectRow)
  const examDate = section.examDate ?? subject.examDate
  const at = now()

  const units = (unitRows.results as Record<string, unknown>[])
    .map((row) => mapUnit(row, examDate, at))
    .sort((a, b) => b.priority - a.priority || (a.review.nextReviewAt ?? 0) - (b.review.nextReviewAt ?? 0))
    .slice(0, limit)

  const items = units.map((unit, index) => ({
    unit,
    mode: mode === 'smart' ? modeFor(unit.review, index) : (mode as StudyMode),
  }))
  return privateJson(c, { items, section: { id: section.id, name: section.name, subjectName: subject.name }, examDate, mode })
})

// A finished session is recorded separately from the per-item attempts so
// streaks and history survive even if a learner abandons a session midway.
sections.post('/:id/sessions', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sectionId = c.req.param('id')
  const section = await db.prepare(`SELECT id FROM sections WHERE owner_sub = ? AND id = ?`).bind(owner, sectionId).first()
  if (!section) return c.json({ error: 'Nie znaleziono działu.' }, 404)
  const input = await c.req.json<{ mode?: string; items?: number; scoreSum?: number; durationMs?: number }>()
  const t = now()
  const mode = ['smart', 'flashcard', 'open', 'feynman'].includes(input.mode ?? '') ? input.mode! : 'smart'
  const sessionId = id()
  await db
    .prepare(`INSERT INTO study_sessions (id, owner_sub, section_id, mode, items, score_sum, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      sessionId,
      owner,
      sectionId,
      mode,
      Math.max(0, Math.min(100, Math.round(Number(input.items) || 0))),
      Math.max(0, Math.min(10_000, Math.round(Number(input.scoreSum) || 0))),
      Math.max(0, Math.min(7_200_000, Math.round(Number(input.durationMs) || 0))),
      t,
    )
    .run()
  await db.prepare(`UPDATE sections SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, sectionId).run()
  return privateJson(c, { id: sessionId }, 201)
})

async function insertUnit(
  db: D1Database,
  owner: string,
  sectionId: string,
  unit: { title: string; definition: string; mechanism: string; example: string; commonPitfall: string; status: 'draft' | 'approved' },
): Promise<string> {
  const unitId = id()
  const t = now()
  await db.batch([
    db
      .prepare(
        `INSERT INTO units (id, owner_sub, section_id, title, definition, mechanism, example, common_pitfall, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(unitId, owner, sectionId, unit.title, unit.definition, unit.mechanism, unit.example, unit.commonPitfall, unit.status, t, t),
    db.prepare(`INSERT INTO review_states (unit_id, owner_sub, section_id, created_at) VALUES (?, ?, ?, ?)`).bind(unitId, owner, sectionId, t),
  ])
  return unitId
}

function mapAttempt(row: Record<string, unknown>) {
  let feedback = null
  if (typeof row.feedback === 'string' && row.feedback) {
    try {
      feedback = JSON.parse(row.feedback)
    } catch {
      feedback = null
    }
  }
  return {
    id: row.id as string,
    unitId: row.unit_id as string,
    unitTitle: (row.unit_title as string | undefined) ?? undefined,
    mode: row.mode as 'flashcard' | 'open' | 'feynman',
    question: String(row.question ?? ''),
    answer: String(row.answer ?? ''),
    rating: row.rating === null ? null : Number(row.rating),
    score: row.score === null ? null : Number(row.score),
    status: (row.status as string | null) ?? null,
    feedback,
    durationMs: Number(row.duration_ms ?? 0),
    createdAt: Number(row.created_at),
  }
}


