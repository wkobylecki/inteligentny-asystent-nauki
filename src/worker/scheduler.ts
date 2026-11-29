// Deterministic spaced-repetition core. No AI, no I/O: pure functions that are
// easy to reason about and to test. The AI only ever produces a quality signal
// (a self-rating or a graded answer); every date, interval and priority below
// is computed here.

import type { MasteryLevel, ReviewState, StudyMode } from '../shared/types'

export const DAY = 86_400_000

export const NEW_REVIEW_STATE: Omit<ReviewState, 'mastery'> & { mastery: MasteryLevel } = {
  ease: 2.5,
  intervalDays: 0,
  repetitions: 0,
  lapses: 0,
  mastery: 'new',
  nextReviewAt: null,
  lastReviewedAt: null,
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round2 = (value: number) => Math.round(value * 100) / 100

/** Local midnight for a timestamp, so "due today" means the learner's today. */
export function startOfDay(ts: number): number {
  const date = new Date(ts)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** 1: nie umiem, 2: zgadłem, 3: z wahaniem, 4: pewnie -> SM-2 quality. */
export function qualityFromRating(rating: number): number {
  if (rating >= 4) return 5
  if (rating === 3) return 4
  if (rating === 2) return 3
  return 1
}

/** A 0–100 answer score folded onto the SM-2 quality scale. */
export function qualityFromScore(score: number): number {
  return clamp(Math.round(score / 20), 0, 5)
}

export function masteryFor(quality: number, repetitions: number, intervalDays: number): MasteryLevel {
  if (quality <= 1) return 'urgent'
  if (quality === 2) return 'shaky'
  if (quality === 3) return 'shaky'
  if (quality >= 4 && repetitions >= 2 && intervalDays >= 3) return 'solid'
  return 'shaky'
}

/**
 * SM-2 with one deliberate change: a failed review comes back the next day
 * instead of being crammed in the same session, and a mastered card keeps its
 * ease. Intervals are capped so a long break never creates a multi-year gap.
 */
export function scheduleReview(previous: ReviewState, quality: number, now = Date.now()): ReviewState {
  const q = clamp(Math.round(quality), 0, 5)
  let ease = previous.ease || 2.5
  let repetitions = previous.repetitions
  let intervalDays = previous.intervalDays
  let lapses = previous.lapses

  if (q < 3) {
    repetitions = 0
    intervalDays = 1
    lapses += 1
    ease = Math.max(1.3, ease - 0.2)
  } else {
    repetitions += 1
    intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 3 : Math.round(Math.max(1, intervalDays) * ease)
    intervalDays = Math.min(180, intervalDays)
    ease = clamp(ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), 1.3, 3)
  }

  return {
    ease: round2(ease),
    intervalDays,
    repetitions,
    lapses,
    mastery: masteryFor(q, repetitions, intervalDays),
    nextReviewAt: startOfDay(now) + intervalDays * DAY,
    lastReviewedAt: now,
  }
}

export function masteryScore(mastery: MasteryLevel): number {
  return mastery === 'solid' ? 100 : mastery === 'shaky' ? 50 : mastery === 'urgent' ? 15 : 0
}

export function daysUntil(date: number | null, now = Date.now()): number | null {
  if (!date) return null
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY)
}

export function examPressure(date: number | null, now = Date.now()): 'none' | 'calm' | 'soon' | 'critical' {
  const days = daysUntil(date, now)
  if (days === null) return 'none'
  if (days < 0) return 'calm'
  if (days <= 3) return 'critical'
  if (days <= 10) return 'soon'
  return 'calm'
}

/**
 * Exam-aware priority. Weak units gain most of the boost, so close to an exam
 * the queue automatically becomes a condensed weak-spot session.
 */
export function priorityOf(review: ReviewState, examDate: number | null, now = Date.now()): number {
  let score = review.mastery === 'urgent' ? 100 : review.mastery === 'shaky' ? 82 : review.mastery === 'new' ? 62 : 28
  if (review.nextReviewAt === null) score += 12
  else {
    const overdue = Math.floor((startOfDay(now) - startOfDay(review.nextReviewAt)) / DAY)
    if (overdue > 0) score += Math.min(30, overdue * 6)
  }
  const daysLeft = daysUntil(examDate, now)
  if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 14) {
    score += Math.round((15 - daysLeft) * (review.mastery === 'solid' ? 1.2 : 2.4))
  }
  return Math.round(score)
}

/** Smart sessions alternate activities by mastery instead of locking one mode. */
export function modeFor(review: ReviewState, index: number): StudyMode {
  if (review.mastery === 'urgent') return 'feynman'
  if (review.mastery === 'solid') return index % 2 === 0 ? 'open' : 'flashcard'
  if (review.mastery === 'shaky') return index % 3 === 2 ? 'open' : 'flashcard'
  return index % 4 === 3 ? 'open' : 'flashcard'
}
