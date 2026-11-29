import { expect, test } from 'bun:test'

import {
  DAY,
  NEW_REVIEW_STATE,
  daysUntil,
  examPressure,
  masteryFor,
  modeFor,
  priorityOf,
  qualityFromRating,
  qualityFromScore,
  scheduleReview,
  startOfDay,
} from '../src/worker/scheduler'

const state = () => ({ ...NEW_REVIEW_STATE, mastery: 'new' as const })

test('ratings map onto the SM-2 quality scale and 1 fails', () => {
  expect(qualityFromRating(1)).toBe(1)
  expect(qualityFromRating(2)).toBe(3)
  expect(qualityFromRating(3)).toBe(4)
  expect(qualityFromRating(4)).toBe(5)
  expect(qualityFromScore(90)).toBe(5)
  expect(qualityFromScore(44)).toBe(2)
})

test('successful reviews grow the interval and reach solid mastery', () => {
  const now = new Date(2026, 10, 3, 10).getTime()
  const first = scheduleReview(state(), 5, now)
  expect(first.repetitions).toBe(1)
  expect(first.intervalDays).toBe(1)
  expect(first.nextReviewAt).toBe(startOfDay(first.lastReviewedAt!) + DAY)
  expect(first.mastery).toBe('shaky')

  const second = scheduleReview(first, 5, now)
  expect(second.repetitions).toBe(2)
  expect(second.intervalDays).toBe(3)
  expect(second.mastery).toBe('solid')

  const third = scheduleReview(second, 5, now)
  expect(third.intervalDays).toBeGreaterThan(3)
  expect(third.ease).toBeGreaterThan(2.5)
})

test('a failed review resets repetitions, lowers ease and returns tomorrow', () => {
  const prev = { ...state(), repetitions: 4, intervalDays: 20, ease: 2.6, mastery: 'solid' as const }
  const failed = scheduleReview(prev, 1)
  expect(failed.repetitions).toBe(0)
  expect(failed.intervalDays).toBe(1)
  expect(failed.lapses).toBe(prev.lapses + 1)
  expect(failed.ease).toBeLessThan(2.6)
  expect(failed.mastery).toBe('urgent')
})

test('intervals are capped and ease never drops below 1.3', () => {
  let current = { ...state(), ease: 1.31, repetitions: 3, intervalDays: 200 }
  current = scheduleReview(current, 1)
  expect(current.ease).toBeGreaterThanOrEqual(1.3)
  const long = scheduleReview({ ...state(), repetitions: 5, intervalDays: 120, ease: 3 }, 5)
  expect(long.intervalDays).toBeLessThanOrEqual(180)
})

test('mastery never claims solid before two repetitions', () => {
  expect(masteryFor(5, 0, 30)).toBe('shaky')
  expect(masteryFor(5, 1, 30)).toBe('shaky')
  expect(masteryFor(5, 2, 3)).toBe('solid')
  expect(masteryFor(2, 9, 9)).toBe('shaky')
  expect(masteryFor(1, 9, 9)).toBe('urgent')
})

test('exam proximity boosts weak units more than mastered ones', () => {
  const now = new Date(2026, 10, 3, 8).getTime()
  const examDate = now + 3 * DAY
  const urgent = { ...state(), mastery: 'urgent' as const, nextReviewAt: startOfDay(now) }
  const solid = { ...state(), mastery: 'solid' as const, nextReviewAt: startOfDay(now) }
  expect(priorityOf(urgent, examDate, now)).toBeGreaterThan(priorityOf(solid, examDate, now))
  expect(priorityOf(urgent, examDate, now)).toBeGreaterThan(priorityOf(urgent, null, now))
  expect(examPressure(examDate, now)).toBe('critical')
  expect(examPressure(now + 40 * DAY, now)).toBe('calm')
  expect(examPressure(null, now)).toBe('none')
  expect(daysUntil(examDate, now)).toBe(3)
})

test('smart sessions pick a mode from mastery', () => {
  expect(modeFor({ ...state(), mastery: 'urgent' }, 0)).toBe('feynman')
  expect(modeFor({ ...state(), mastery: 'solid' }, 0)).toBe('open')
  expect(modeFor({ ...state(), mastery: 'solid' }, 1)).toBe('flashcard')
  expect(modeFor({ ...state(), mastery: 'new' }, 0)).toBe('flashcard')
  expect(modeFor({ ...state(), mastery: 'new' }, 3)).toBe('open')
})
