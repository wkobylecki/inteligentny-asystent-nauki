import { Hono } from 'hono'

import { privateJson } from '../auth'
import { mapSubject, mapUnit, now, SECTION_SELECT, SUBJECT_SELECT, streakFrom } from '../db'
import type { AppContext } from '../env'
import type { MasteryBreakdown } from '../../shared/types'
import { aiMode, aiModel } from '../ai'
import { daysUntil, startOfDay } from '../scheduler'

export const dashboard = new Hono<AppContext>()

dashboard.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const t = now()
  const today = startOfDay(t)

  const [subjectRows, totals, breakdownRows, dueRows, weakRows, examRows, recentRows, accuracyRow, sessionDays] = await db.batch([
    db.prepare(`${SUBJECT_SELECT} WHERE s.owner_sub = ? ORDER BY COALESCE(s.exam_date, 9999999999999) ASC, s.updated_at DESC`).bind(t, owner),
    db.prepare(`SELECT (SELECT COUNT(*) FROM sections WHERE owner_sub = ?) AS sections, (SELECT COUNT(*) FROM units WHERE owner_sub = ?) AS units, (SELECT COUNT(*) FROM units WHERE owner_sub = ? AND status = 'approved') AS approved, (SELECT COUNT(*) FROM units WHERE owner_sub = ? AND status = 'draft') AS drafts`).bind(owner, owner, owner, owner),
    db.prepare(`SELECT COALESCE(r.mastery, 'new') AS mastery, COUNT(*) AS n FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.owner_sub = ? AND u.status = 'approved' GROUP BY COALESCE(r.mastery, 'new')`).bind(owner),
    db
      .prepare(
        `SELECT SUM(CASE WHEN r.next_review_at IS NULL OR r.next_review_at <= ? THEN 1 ELSE 0 END) AS due, SUM(CASE WHEN r.next_review_at IS NOT NULL AND r.next_review_at < ? THEN 1 ELSE 0 END) AS overdue FROM units u LEFT JOIN review_states r ON r.unit_id = u.id WHERE u.owner_sub = ? AND u.status = 'approved'`,
      )
      .bind(t, today, owner),
    db
      .prepare(
        `SELECT u.*, r.ease, r.interval_days, r.repetitions, r.lapses, r.mastery, r.next_review_at, r.last_reviewed_at,
           sec.name AS section_name, sub.name AS subject_name, sub.hue AS hue, COALESCE(sec.exam_date, sub.exam_date) AS exam_date
         FROM units u
         LEFT JOIN review_states r ON r.unit_id = u.id
         JOIN sections sec ON sec.id = u.section_id
         JOIN subjects sub ON sub.id = sec.subject_id
         WHERE u.owner_sub = ? AND u.status = 'approved' AND COALESCE(r.mastery, 'new') IN ('urgent', 'shaky', 'new')
         ORDER BY CASE COALESCE(r.mastery, 'new') WHEN 'urgent' THEN 0 WHEN 'new' THEN 1 ELSE 2 END, r.next_review_at ASC LIMIT 12`,
      )
      .bind(owner),
    db
      .prepare(
        `SELECT 'subject' AS kind, id, name, NULL AS subject_name, exam_goal AS goal, exam_date AS date, hue FROM subjects WHERE owner_sub = ? AND exam_date IS NOT NULL
         UNION ALL
         SELECT 'section' AS kind, sec.id, sec.name, sub.name AS subject_name, sec.exam_goal AS goal, sec.exam_date AS date, sub.hue
         FROM sections sec JOIN subjects sub ON sub.id = sec.subject_id WHERE sec.owner_sub = ? AND sec.exam_date IS NOT NULL
         ORDER BY date ASC LIMIT 8`,
      )
      .bind(owner, owner),
    db
      .prepare(
        `SELECT a.*, u.title AS unit_title FROM attempts a LEFT JOIN units u ON u.id = a.unit_id WHERE a.owner_sub = ? ORDER BY a.created_at DESC LIMIT 6`,
      )
      .bind(owner),
    db.prepare(`SELECT AVG(score) AS accuracy FROM attempts WHERE owner_sub = ? AND score IS NOT NULL AND created_at >= ?`).bind(owner, t - 30 * 86_400_000),
    db.prepare(`SELECT DISTINCT date(created_at / 1000, 'unixepoch') AS day FROM study_sessions WHERE owner_sub = ?`).bind(owner),
  ])

  const counts = totals.results[0] as { sections: number; units: number; approved: number; drafts: number }
  const breakdown: MasteryBreakdown = { new: 0, shaky: 0, solid: 0, urgent: 0 }
  for (const row of breakdownRows.results as { mastery: string; n: number }[]) {
    if (row.mastery === 'solid' || row.mastery === 'shaky' || row.mastery === 'urgent' || row.mastery === 'new') breakdown[row.mastery] = Number(row.n)
  }
  const due = dueRows.results[0] as { due: number | null; overdue: number | null } | undefined
  const subjects = (subjectRows.results as Record<string, unknown>[]).map(mapSubject)

  const weakUnits = (weakRows.results as Record<string, unknown>[]).map((row) => ({
    ...mapUnit(row, row.exam_date as number | null, t),
    sectionName: row.section_name as string,
    subjectName: row.subject_name as string,
    subjectHue: Number(row.hue ?? 250),
  }))

  const exams = (examRows.results as Record<string, unknown>[])
    .map((row) => ({
      id: row.id as string,
      kind: row.kind as 'subject' | 'section',
      name: row.name as string,
      subjectName: (row.subject_name as string | null) ?? (row.name as string),
      goal: (row.goal as string | null) ?? null,
      date: Number(row.date),
      daysLeft: daysUntil(Number(row.date), t) ?? 0,
      weakUnits: 0,
    }))
    .filter((exam) => exam.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft)

  const streak = streakFrom(new Set((sessionDays.results as { day: string }[]).map((row) => row.day)))
  const accuracy = accuracyRow.results[0] as { accuracy: number | null } | undefined

  return privateJson(c, {
    ai: { mode: aiMode(c.env), model: aiModel(c.env) },
    streak: streak.current,
    totals: {
      subjects: subjects.length,
      sections: Number(counts.sections),
      units: Number(counts.units),
      approved: Number(counts.approved),
      drafts: Number(counts.drafts),
      dueToday: Number(due?.due ?? 0),
      overdue: Number(due?.overdue ?? 0),
      mastered: breakdown.solid,
      accuracy: accuracy?.accuracy === null || accuracy?.accuracy === undefined ? null : Math.round(Number(accuracy.accuracy)),
    },
    breakdown,
    subjects,
    weakUnits,
    exams,
    recent: (recentRows.results as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      unitId: row.unit_id as string,
      unitTitle: (row.unit_title as string | undefined) ?? undefined,
      mode: row.mode as 'flashcard' | 'open' | 'feynman',
      question: String(row.question ?? ''),
      answer: String(row.answer ?? ''),
      rating: row.rating === null ? null : Number(row.rating),
      score: row.score === null ? null : Number(row.score),
      status: (row.status as string | null) ?? null,
      feedback: null,
      durationMs: Number(row.duration_ms ?? 0),
      createdAt: Number(row.created_at),
    })),
  })
})

/** Sections that have approved units, for the "start today" launcher. */
dashboard.get('/plan', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db
    .prepare(`${SECTION_SELECT} WHERE s.owner_sub = ? AND (SELECT COUNT(*) FROM units u WHERE u.section_id = s.id AND u.status = 'approved') > 0 ORDER BY due_count DESC, exam_date ASC LIMIT 10`)
    .bind(now(), owner)
    .all()
  return privateJson(c, { items: rows.results })
})
