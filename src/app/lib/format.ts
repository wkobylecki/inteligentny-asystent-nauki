import type { MasteryLevel } from '../../shared/types'

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = now - ts
  const minutes = Math.round(diff / 60_000)
  if (Math.abs(minutes) < 1) return 'przed chwilą'
  if (Math.abs(minutes) < 60) return minutes > 0 ? `${minutes} min temu` : `za ${-minutes} min`
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return hours > 0 ? `${hours} godz. temu` : `za ${-hours} godz.`
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 7) {
    if (days === 1) return 'wczoraj'
    if (days === -1) return 'jutro'
    return days > 0 ? `${days} dni temu` : `za ${-days} dni`
  }
  return new Date(ts).toLocaleDateString('pl-PL', { month: 'short', day: 'numeric' })
}

export function shortDate(value: number | string | null | undefined): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(`${value}T00:00:00`) : new Date(value)
  return date.toLocaleDateString('pl-PL', { month: 'short', day: 'numeric' })
}

export function longDate(value: number | string | null | undefined): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(`${value}T00:00:00`) : new Date(value)
  return date.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function dueLabel(dueAt: number | null): { label: string; tone: 'danger' | 'warning' | 'muted' } {
  if (!dueAt) return { label: 'Nowe', tone: 'warning' }
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  if (dueAt < start.getTime()) return { label: 'Zaległe', tone: 'danger' }
  if (dueAt < start.getTime() + 86_400_000) return { label: 'Dziś', tone: 'warning' }
  if (dueAt < start.getTime() + 2 * 86_400_000) return { label: 'Jutro', tone: 'muted' }
  return { label: shortDate(dueAt), tone: 'muted' }
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function toDateInput(ts: number | null): string {
  if (!ts) return ''
  const date = new Date(ts)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function fromDateInput(value: string): number | null {
  return value ? new Date(`${value}T09:00:00`).getTime() : null
}

export const MASTERY_LABEL: Record<MasteryLevel, string> = {
  new: 'Nowe',
  shaky: 'Chwiejne',
  solid: 'Opanowane',
  urgent: 'Pilne',
}

export const MASTERY_TONE: Record<MasteryLevel, 'neutral' | 'success' | 'warning' | 'danger'> = {
  new: 'neutral',
  shaky: 'warning',
  solid: 'success',
  urgent: 'danger',
}

export const MODE_LABEL: Record<string, string> = {
  flashcard: 'Fiszka z samooceną',
  open: 'Pytanie otwarte',
  feynman: 'Technika Feynmana',
  smart: 'Sesja inteligentna',
}

export function plural(count: number, one: string, few: string, many: string): string {
  if (count === 1) return one
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return few
  return many
}

export function daysLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)} dni po terminie`
  if (days === 0) return 'dziś'
  if (days === 1) return 'jutro'
  return `za ${days} ${plural(days, 'dzień', 'dni', 'dni')}`
}
