import { AlertCircle, ArrowRight, BadgeCheck, Brain, CalendarClock, CheckCircle2, Lightbulb, ListChecks, Sparkles, Target, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'

import type { AttemptFeedback, MasteryBreakdown, MasteryLevel } from '../../shared/types'
import { cx } from '../lib/cx'
import { daysLabel, MASTERY_LABEL, MASTERY_TONE } from '../lib/format'
import { Badge } from './ui'

export function MasteryBadge({ level, className }: { level: MasteryLevel; className?: string }) {
  return (
    <Badge tone={MASTERY_TONE[level]} dot className={className}>
      {MASTERY_LABEL[level]}
    </Badge>
  )
}

export function AiBadge({ mode }: { mode: 'live' | 'demo' }) {
  return mode === 'live' ? (
    <Badge tone="success" className="gap-1">
      <Sparkles className="size-3" /> AI aktywne
    </Badge>
  ) : (
    <Badge tone="warning" className="gap-1">
      <Sparkles className="size-3" /> Tryb demo AI
    </Badge>
  )
}

export function ExamBadge({ date, goal, daysLeft }: { date: number | null; goal?: string | null; daysLeft?: number | null }) {
  if (!date) return null
  const days = daysLeft ?? Math.round((date - Date.now()) / 86_400_000)
  const critical = days >= 0 && days <= 3
  return (
    <Badge tone={critical ? 'danger' : days >= 0 && days <= 10 ? 'warning' : 'neutral'} className="gap-1.5">
      <CalendarClock className="size-3.5" />
      {goal || 'Egzamin'} · {daysLabel(days)}
    </Badge>
  )
}

export function BreakdownBar({ breakdown, className }: { breakdown: MasteryBreakdown; className?: string }) {
  const total = breakdown.new + breakdown.shaky + breakdown.solid + breakdown.urgent
  if (total === 0) return <div className={cx('h-2 rounded-full bg-raised', className)} />
  const segments: { key: MasteryLevel; color: string }[] = [
    { key: 'solid', color: 'bg-success' },
    { key: 'shaky', color: 'bg-warning' },
    { key: 'urgent', color: 'bg-danger' },
    { key: 'new', color: 'bg-line-strong' },
  ]
  return (
    <div className={cx('flex h-2 gap-0.5 overflow-hidden rounded-full bg-raised', className)}>
      {segments.map(({ key, color }) =>
        breakdown[key] > 0 ? <span key={key} className={cx('h-full', color)} style={{ width: `${(breakdown[key] / total) * 100}%` }} /> : null,
      )}
    </div>
  )
}

export function MasteryLegend({ breakdown }: { breakdown: MasteryBreakdown }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
      <span className="inline-flex items-center gap-1"><span className="round size-2 rounded-full bg-success" />{breakdown.solid} opanowane</span>
      <span className="inline-flex items-center gap-1"><span className="round size-2 rounded-full bg-warning" />{breakdown.shaky} chwiejne</span>
      <span className="inline-flex items-center gap-1"><span className="round size-2 rounded-full bg-danger" />{breakdown.urgent} pilne</span>
      <span className="inline-flex items-center gap-1"><span className="round size-2 rounded-full bg-line-strong" />{breakdown.new} nowe</span>
    </div>
  )
}

export function ScoreRing({ score, size = 96 }: { score: number; size?: number }) {
  const radius = 44
  const color = score >= 75 ? 'var(--color-success)' : score >= 45 ? 'var(--color-warning)' : 'var(--color-danger)'
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--color-raised)" strokeWidth="7" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={2 * Math.PI * radius}
          strokeDashoffset={2 * Math.PI * radius * (1 - score / 100)}
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <span className="text-[22px] font-bold tabular-nums">{score}%</span>
    </div>
  )
}

const STATUS: Record<AttemptFeedback['status'], { label: string; tone: 'success' | 'warning' | 'danger'; icon: ReactNode }> = {
  correct: { label: 'Poprawna odpowiedź', tone: 'success', icon: <CheckCircle2 className="size-4" /> },
  partial: { label: 'Odpowiedź częściowa', tone: 'warning', icon: <AlertCircle className="size-4" /> },
  incorrect: { label: 'Odpowiedź niepoprawna', tone: 'danger', icon: <XCircle className="size-4" /> },
}

export function FeedbackPanel({ feedback, demo }: { feedback: AttemptFeedback; demo: boolean }) {
  const status = STATUS[feedback.status]
  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <header className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 sm:px-6">
        <ScoreRing score={feedback.score} />
        <div className="min-w-0 flex-1">
          <Badge tone={status.tone} className="gap-1.5">
            {status.icon}
            {status.label}
          </Badge>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            {feedback.score >= 75
              ? 'Rozumiesz mechanizm. Ta odpowiedź odsunie powtórkę w czasie.'
              : feedback.score >= 45
                ? 'Masz część obrazu, ale luka jest konkretna. Poprawka wróci szybciej.'
                : 'To pojęcie wróci jutro. Przejdź krok po kroku przez wyjaśnienie.'}
          </p>
        </div>
      </header>

      <div className="grid divide-y divide-line">
        <section className="px-5 py-4 sm:px-6">
          <h3 className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-success">
            <BadgeCheck className="size-4" /> Co było poprawne
          </h3>
          <p className="mt-1.5 text-[14px] leading-relaxed">{feedback.whatWasRight}</p>
        </section>
        <section className="px-5 py-4 sm:px-6">
          <h3 className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-danger">
            <AlertCircle className="size-4" /> Luka lub błąd
          </h3>
          <p className="mt-1.5 text-[14px] leading-relaxed">{feedback.missingOrWrong}</p>
        </section>
        <section className="px-5 py-4 sm:px-6">
          <h3 className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-accent">
            <ListChecks className="size-4" /> Krok po kroku
          </h3>
          <ol className="mt-2 grid gap-2">
            {feedback.stepByStep.map((step, index) => (
              <li key={index} className="flex gap-3 text-[14px] leading-relaxed">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-bold text-accent">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
        {feedback.followUpQuestion && (
          <section className="bg-accent-soft/40 px-5 py-4 sm:px-6">
            <h3 className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-accent">
              <Lightbulb className="size-4" /> Pytanie kontrolne
            </h3>
            <p className="mt-1.5 text-[14px] font-medium leading-relaxed">{feedback.followUpQuestion}</p>
            <p className="mt-1 text-[12px] text-muted">Odpowiedz sobie na głos, zanim przejdziesz dalej.</p>
          </section>
        )}
      </div>
      {demo && (
        <footer className="border-t border-line bg-warning-soft/60 px-5 py-3 text-[12px] text-warning sm:px-6">
          Ocena z trybu demo opiera się na pokryciu pojęć, nie na rozumieniu semantycznym. Dodaj klucz API, aby włączyć pełną diagnozę AI.
        </footer>
      )}
    </div>
  )
}

export function StatTile({ label, value, note, tone = 'neutral', icon }: { label: string; value: string | number; note?: string; tone?: 'neutral' | 'danger' | 'warning' | 'success' | 'accent'; icon?: ReactNode }) {
  const tones = {
    neutral: 'text-fg',
    danger: 'text-danger',
    warning: 'text-warning',
    success: 'text-success',
    accent: 'text-accent',
  }
  return (
    <div className="rounded-card bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-muted">{label}</p>
        {icon && <span className="text-faint">{icon}</span>}
      </div>
      <p className={cx('mt-1.5 text-[26px] font-bold tabular-nums tracking-tight', tones[tone])}>{value}</p>
      {note && <p className="mt-0.5 text-[11.5px] text-faint">{note}</p>}
    </div>
  )
}

export function ModeIcon({ mode, className }: { mode: string; className?: string }) {
  if (mode === 'feynman') return <Lightbulb className={className} />
  if (mode === 'open') return <Brain className={className} />
  if (mode === 'smart') return <Sparkles className={className} />
  return <Target className={className} />
}

export function ArrowLink({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 text-[13px] font-medium text-accent', className)}>
      {children} <ArrowRight className="size-3.5" />
    </span>
  )
}
