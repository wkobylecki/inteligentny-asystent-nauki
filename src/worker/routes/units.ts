import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import type { ReviewState, StudyMode } from '../../shared/types'
import { NEW_REVIEW_STATE, qualityFromRating, qualityFromScore, scheduleReview } from '../scheduler'
import { AiError, evaluateAnswer, makeQuestion } from '../ai'

export const units = new Hono<AppContext>()

type UnitRow = {
  id: string
  section_id: string
  title: string
  definition: string
  mechanism: string
  example: string
  common_pitfall: string
  status: string
  ease: number | null
  interval_days: number | null
  repetitions: number | null
  lapses: number | null
  mastery: string | null
  next_review_at: number | null
  last_reviewed_at: number | null
}

const UNIT_ROW_SELECT = `
  SELECT u.*, r.ease, r.interval_days, r.repetitions, r.lapses, r.mastery, r.next_review_at, r.last_reviewed_at
  FROM units u LEFT JOIN review_states r ON r.unit_id = u.id
  WHERE u.owner_sub = ? AND u.id = ?`

async function loadUnit(db: D1Database, owner: string, unitId: string): Promise<UnitRow | null> {
  return db.prepare(UNIT_ROW_SELECT).bind(owner, unitId).first<UnitRow>()
}

function reviewFromRow(row: UnitRow): ReviewState {
  return {
    ease: Number(row.ease ?? NEW_REVIEW_STATE.ease),
    intervalDays: Number(row.interval_days ?? 0),
    repetitions: Number(row.repetitions ?? 0),
    lapses: Number(row.lapses ?? 0),
    mastery: (row.mastery as ReviewState['mastery'] | null) ?? 'new',
    nextReviewAt: row.next_review_at ?? null,
    lastReviewedAt: row.last_reviewed_at ?? null,
  }
}

function unitForPrompt(row: UnitRow, review: ReviewState) {
  return {
    id: row.id,
    sectionId: row.section_id,
    title: row.title,
    definition: row.definition,
    mechanism: row.mechanism,
    example: row.example,
    commonPitfall: row.common_pitfall,
    status: (row.status === 'draft' ? 'draft' : 'approved') as 'draft' | 'approved',
    review,
    priority: 0,
    createdAt: 0,
    updatedAt: 0,
  }
}

async function saveReview(
  db: D1Database,
  owner: string,
  sectionId: string,
  unitId: string,
  state: ReviewState,
  t: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO review_states (unit_id, owner_sub, section_id, ease, interval_days, repetitions, lapses, mastery, next_review_at, last_reviewed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(unit_id) DO UPDATE SET ease = excluded.ease, interval_days = excluded.interval_days, repetitions = excluded.repetitions,
         lapses = excluded.lapses, mastery = excluded.mastery, next_review_at = excluded.next_review_at, last_reviewed_at = excluded.last_reviewed_at`,
    )
    .bind(unitId, owner, sectionId, state.ease, state.intervalDays, state.repetitions, state.lapses, state.mastery, state.nextReviewAt, state.lastReviewedAt, t)
    .run()
}

units.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{
    title?: string
    definition?: string
    mechanism?: string
    example?: string
    commonPitfall?: string
    status?: 'draft' | 'approved'
  }>()
  const existing = await loadUnit(db, owner, c.req.param('id'))
  if (!existing) return c.json({ error: 'Nie znaleziono pojęcia.' }, 404)
  const title = (input.title ?? existing.title).trim().slice(0, 160)
  const definition = (input.definition ?? existing.definition).trim().slice(0, 2000)
  if (!title || !definition) return c.json({ error: 'Pojęcie musi mieć nazwę i definicję.' }, 400)
  const status = input.status === 'approved' || input.status === 'draft' ? input.status : existing.status
  await db
    .prepare(`UPDATE units SET title = ?, definition = ?, mechanism = ?, example = ?, common_pitfall = ?, status = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      title,
      definition,
      (input.mechanism ?? existing.mechanism).trim().slice(0, 2000),
      (input.example ?? existing.example).trim().slice(0, 2000),
      (input.commonPitfall ?? existing.common_pitfall).trim().slice(0, 2000),
      status,
      now(),
      owner,
      existing.id,
    )
    .run()
  return privateJson(c, { ok: true })
})

units.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const unitId = c.req.param('id')
  const existing = await loadUnit(db, owner, unitId)
  if (!existing) return c.json({ error: 'Nie znaleziono pojęcia.' }, 404)
  await db.batch([
    db.prepare(`DELETE FROM attempts WHERE owner_sub = ? AND unit_id = ?`).bind(owner, unitId),
    db.prepare(`DELETE FROM review_states WHERE owner_sub = ? AND unit_id = ?`).bind(owner, unitId),
    db.prepare(`DELETE FROM units WHERE owner_sub = ? AND id = ?`).bind(owner, unitId),
  ])
  return privateJson(c, { ok: true })
})

units.post('/:id/question', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ mode?: StudyMode }>().catch(() => ({ mode: undefined }))
  const mode = input.mode === 'feynman' ? 'feynman' : 'open'
  const row = await loadUnit(db, owner, c.req.param('id'))
  if (!row) return c.json({ error: 'Nie znaleziono pojęcia.' }, 404)
  const review = reviewFromRow(row)
  try {
    const result = await makeQuestion(c.env, unitForPrompt(row, review), mode)
    return privateJson(c, { ...result.question, mode: result.mode })
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.message, code: 'ai_error' }, error.status as 502)
    throw error
  }
})

/** Flashcard self-rating: 1–4, mapped to an SM-2 quality internally. */
units.post('/:id/review', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ rating?: number; durationMs?: number }>()
  const rating = Math.round(Number(input.rating))
  if (!(rating >= 1 && rating <= 4)) return c.json({ error: 'Ocena musi być w skali 1–4.' }, 400)
  const row = await loadUnit(db, owner, c.req.param('id'))
  if (!row) return c.json({ error: 'Nie znaleziono pojęcia.' }, 404)

  const t = now()
  const review = scheduleReview(reviewFromRow(row), qualityFromRating(rating), t)
  await saveReview(db, owner, row.section_id, row.id, review, t)
  await db
    .prepare(`INSERT INTO attempts (id, owner_sub, section_id, unit_id, mode, question, answer, rating, score, status, feedback, duration_ms, created_at) VALUES (?, ?, ?, ?, 'flashcard', '', '', ?, NULL, NULL, NULL, ?, ?)`)
    .bind(id(), owner, row.section_id, row.id, rating, Math.max(0, Math.round(Number(input.durationMs) || 0)), t)
    .run()
  return privateJson(c, { review })
})

/** Open question or Feynman explanation: AI feedback plus a new schedule. */
units.post('/:id/attempt', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ mode?: string; question?: string; answer?: string; durationMs?: number }>()
  const mode = input.mode === 'feynman' ? 'feynman' : input.mode === 'open' ? 'open' : null
  if (!mode) return c.json({ error: 'Nieznany tryb odpowiedzi.' }, 400)
  const answer = (input.answer ?? '').trim()
  if (answer.length < 3) return c.json({ error: 'Napisz odpowiedź własnymi słowami.' }, 400)
  if (answer.length > 6000) return c.json({ error: 'Odpowiedź jest zbyt długa.' }, 400)
  const row = await loadUnit(db, owner, c.req.param('id'))
  if (!row) return c.json({ error: 'Nie znaleziono pojęcia.' }, 404)
  const reviewBefore = reviewFromRow(row)
  const question = (input.question ?? '').trim().slice(0, 1200)

  let result
  try {
    result = await evaluateAnswer(c.env, unitForPrompt(row, reviewBefore), question, answer, mode)
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.message, code: 'ai_error' }, error.status as 502)
    throw error
  }

  const t = now()
  const review = scheduleReview(reviewBefore, qualityFromScore(result.feedback.score), t)
  await saveReview(db, owner, row.section_id, row.id, review, t)
  await db
    .prepare(
      `INSERT INTO attempts (id, owner_sub, section_id, unit_id, mode, question, answer, rating, score, status, feedback, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id(),
      owner,
      row.section_id,
      row.id,
      mode,
      question,
      answer,
      result.feedback.score,
      result.feedback.status,
      JSON.stringify(result.feedback),
      Math.max(0, Math.round(Number(input.durationMs) || 0)),
      t,
    )
    .run()
  return privateJson(c, { feedback: result.feedback, review, mode: result.mode })
})

units.get('/:id/attempts', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db.prepare(`SELECT * FROM attempts WHERE owner_sub = ? AND unit_id = ? ORDER BY created_at DESC LIMIT 20`).bind(owner, c.req.param('id')).all()
  return privateJson(c, { items: rows.results })
})
