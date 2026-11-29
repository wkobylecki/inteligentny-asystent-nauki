import type { MiddlewareHandler } from 'hono'

import { priorityOf } from './scheduler'
import type { AppContext } from './env'
import type { KnowledgeUnit, MasteryBreakdown, MasteryLevel, ReviewState, Subject, SectionSummary } from '../shared/types'

// D1 is SQLite. There is no migration runner on the target host, so the schema
// is created idempotently on first use. Add new statements at the end; never
// rewrite ones that have already shipped.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    owner_sub TEXT PRIMARY KEY,
    seeded_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS seeds (
    owner_sub TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    seeded_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    hue INTEGER NOT NULL DEFAULT 250,
    exam_goal TEXT,
    exam_date INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS subjects_owner ON subjects(owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS sections (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    exam_goal TEXT,
    exam_date INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sections_owner ON sections(owner_sub, subject_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS materials (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    section_id TEXT NOT NULL,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'text',
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS materials_section ON materials(owner_sub, section_id)`,
  `CREATE TABLE IF NOT EXISTS units (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    section_id TEXT NOT NULL,
    title TEXT NOT NULL,
    definition TEXT NOT NULL,
    mechanism TEXT NOT NULL,
    example TEXT NOT NULL,
    common_pitfall TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS units_section ON units(owner_sub, section_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS review_states (
    unit_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    section_id TEXT NOT NULL,
    ease REAL NOT NULL DEFAULT 2.5,
    interval_days INTEGER NOT NULL DEFAULT 0,
    repetitions INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    mastery TEXT NOT NULL DEFAULT 'new',
    next_review_at INTEGER,
    last_reviewed_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS review_owner ON review_states(owner_sub, section_id, next_review_at)`,
  `CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    section_id TEXT NOT NULL,
    unit_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    question TEXT NOT NULL DEFAULT '',
    answer TEXT NOT NULL DEFAULT '',
    rating INTEGER,
    score INTEGER,
    status TEXT,
    feedback TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS attempts_owner ON attempts(owner_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS attempts_unit ON attempts(owner_sub, unit_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS study_sessions (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    section_id TEXT,
    mode TEXT NOT NULL,
    items INTEGER NOT NULL DEFAULT 0,
    score_sum INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS study_sessions_owner ON study_sessions(owner_sub, created_at DESC)`,
]

const ready = new WeakMap<D1Database, Promise<void>>()

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = db
      .batch(SCHEMA.map((sql) => db.prepare(sql)))
      .then(() => undefined)
      .catch((error) => {
        ready.delete(db)
        throw error
      })
    ready.set(db, pending)
  }
  return pending
}

export const requireDb: MiddlewareHandler<AppContext> = async (c, next) => {
  const db = c.env.DB
  if (!db) {
    return c.json({ error: 'database_missing', message: 'No database is attached yet. Add D1 storage named DB and redeploy.' }, 503)
  }
  await ensureSchema(db)
  c.set('db', db)
  await next()
}

export const id = () => crypto.randomUUID()
export const now = () => Date.now()

export function hueFor(text: string): number {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

type Row = Record<string, unknown>
const num = (value: unknown, fallback = 0) => (value === null || value === undefined ? fallback : Number(value))
const nullableNum = (value: unknown) => (value === null || value === undefined ? null : Number(value))

const MASTERY_SQL = `CASE r.mastery WHEN 'solid' THEN 100 WHEN 'shaky' THEN 50 WHEN 'urgent' THEN 15 ELSE 0 END`

export const SUBJECT_SELECT = `
  SELECT s.*,
    (SELECT COUNT(*) FROM sections sec WHERE sec.subject_id = s.id AND sec.owner_sub = s.owner_sub) AS section_count,
    (SELECT COUNT(*) FROM units u JOIN sections sec2 ON sec2.id = u.section_id WHERE sec2.subject_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved') AS unit_count,
    (SELECT COUNT(*) FROM units u JOIN sections sec3 ON sec3.id = u.section_id LEFT JOIN review_states r ON r.unit_id = u.id WHERE sec3.subject_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved' AND (r.next_review_at IS NULL OR r.next_review_at <= ?)) AS due_count,
    (SELECT COALESCE(AVG(${MASTERY_SQL}), 0) FROM units u JOIN sections sec4 ON sec4.id = u.section_id LEFT JOIN review_states r ON r.unit_id = u.id WHERE sec4.subject_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved') AS mastery,
    (SELECT COUNT(*) FROM units u2 JOIN sections sec5 ON sec5.id = u2.section_id LEFT JOIN review_states r ON r.unit_id = u2.id WHERE sec5.subject_id = s.id AND u2.owner_sub = s.owner_sub AND u2.status = 'approved' AND r.mastery IS NULL) AS m_new,
    (SELECT COUNT(*) FROM units u2 JOIN sections sec6 ON sec6.id = u2.section_id LEFT JOIN review_states r ON r.unit_id = u2.id WHERE sec6.subject_id = s.id AND u2.owner_sub = s.owner_sub AND u2.status = 'approved' AND r.mastery = 'shaky') AS m_shaky,
    (SELECT COUNT(*) FROM units u2 JOIN sections sec7 ON sec7.id = u2.section_id LEFT JOIN review_states r ON r.unit_id = u2.id WHERE sec7.subject_id = s.id AND u2.owner_sub = s.owner_sub AND u2.status = 'approved' AND r.mastery = 'solid') AS m_solid,
    (SELECT COUNT(*) FROM units u2 JOIN sections sec8 ON sec8.id = u2.section_id LEFT JOIN review_states r ON r.unit_id = u2.id WHERE sec8.subject_id = s.id AND u2.owner_sub = s.owner_sub AND u2.status = 'approved' AND r.mastery = 'urgent') AS m_urgent
  FROM subjects s`

function breakdownOf(row: Row): MasteryBreakdown {
  return { new: num(row.m_new), shaky: num(row.m_shaky), solid: num(row.m_solid), urgent: num(row.m_urgent) }
}

export function mapSubject(row: Row): Subject {
  return {
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    hue: num(row.hue, 250),
    examGoal: (row.exam_goal as string | null) ?? null,
    examDate: nullableNum(row.exam_date),
    sectionCount: num(row.section_count),
    unitCount: num(row.unit_count),
    dueCount: num(row.due_count),
    mastery: Math.round(num(row.mastery)),
    breakdown: breakdownOf(row),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
  }
}

export const SECTION_SELECT = `
  SELECT s.*,
    (SELECT COUNT(*) FROM units u WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved') AS unit_count,
    (SELECT COUNT(*) FROM units u WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'draft') AS draft_count,
    (SELECT COUNT(*) FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved' AND (r.next_review_at IS NULL OR r.next_review_at <= ?)) AS due_count,
    (SELECT COALESCE(AVG(${MASTERY_SQL}), 0) FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved') AS mastery,
    (SELECT COUNT(*) FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved' AND r.mastery IS NULL) AS m_new,
    (SELECT COUNT(*) FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved' AND r.mastery = 'shaky') AS m_shaky,
    (SELECT COUNT(*) FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved' AND r.mastery = 'solid') AS m_solid,
    (SELECT COUNT(*) FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.section_id = s.id AND u.owner_sub = s.owner_sub AND u.status = 'approved' AND r.mastery = 'urgent') AS m_urgent,
    (SELECT MAX(created_at) FROM study_sessions se WHERE se.section_id = s.id AND se.owner_sub = s.owner_sub) AS last_studied_at
  FROM sections s`

export function mapSection(row: Row): SectionSummary {
  return {
    id: row.id as string,
    subjectId: row.subject_id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    examGoal: (row.exam_goal as string | null) ?? null,
    examDate: nullableNum(row.exam_date),
    unitCount: num(row.unit_count),
    draftCount: num(row.draft_count),
    dueCount: num(row.due_count),
    mastery: Math.round(num(row.mastery)),
    breakdown: breakdownOf(row),
    lastStudiedAt: nullableNum(row.last_studied_at),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
  }
}

export const UNIT_SELECT = `
  SELECT u.*, r.ease, r.interval_days, r.repetitions, r.lapses, r.mastery, r.next_review_at, r.last_reviewed_at
  FROM units u LEFT JOIN review_states r ON r.unit_id = u.id`

export function mapUnit(row: Row, examDate: number | null = null, at = now()): KnowledgeUnit {
  const review: ReviewState = {
    ease: num(row.ease, 2.5),
    intervalDays: num(row.interval_days),
    repetitions: num(row.repetitions),
    lapses: num(row.lapses),
    mastery: ((row.mastery as MasteryLevel | null) ?? 'new') as MasteryLevel,
    nextReviewAt: nullableNum(row.next_review_at),
    lastReviewedAt: nullableNum(row.last_reviewed_at),
  }
  return {
    id: row.id as string,
    sectionId: row.section_id as string,
    title: row.title as string,
    definition: row.definition as string,
    mechanism: row.mechanism as string,
    example: row.example as string,
    commonPitfall: row.common_pitfall as string,
    status: (row.status as 'draft' | 'approved') ?? 'draft',
    review,
    priority: priorityOf(review, examDate, at),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
  }
}

/** Consecutive days with at least one recorded session, ending today or yesterday. */
export function streakFrom(days: Set<string>): { current: number; longest: number } {
  const key = (d: Date) => d.toISOString().slice(0, 10)
  const cursor = new Date()
  cursor.setUTCHours(0, 0, 0, 0)
  if (!days.has(key(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1)
  let current = 0
  while (days.has(key(cursor))) {
    current++
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  const sorted = [...days].sort()
  let longest = 0
  let run = 0
  let previous: string | null = null
  for (const day of sorted) {
    if (previous) {
      const prev = new Date(previous)
      prev.setUTCDate(prev.getUTCDate() + 1)
      run = key(prev) === day ? run + 1 : 1
    } else run = 1
    longest = Math.max(longest, run)
    previous = day
  }
  return { current, longest: Math.max(longest, current) }
}
