import { AlertTriangle, ArrowRight, BookOpen, Brain, CalendarClock, CheckCircle2, Clock, Flame, Plus, Sparkles, Target, TrendingUp } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { AiBadge, BreakdownBar, MasteryBadge, MasteryLegend, ModeIcon, StatTile } from '../components/bits'
import { Button, Card, EmptyState, PageHeader, Skeleton } from '../components/ui'
import { useDashboard, useMe } from '../lib/api'
import { daysLabel, MODE_LABEL, plural, relativeTime } from '../lib/format'

export function Dashboard() {
  const navigate = useNavigate()
  const { data, isLoading, error } = useDashboard()
  const { data: me } = useMe()

  if (isLoading) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-[176px] rounded-card" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[104px] rounded-card" />)}
        </div>
        <Skeleton className="h-64 rounded-card" />
      </div>
    )
  }
  if (error || !data) {
    return <EmptyState icon={<AlertTriangle />} title="Nie udało się wczytać pulpitu" description={error?.message} />
  }

  const first = data.weakUnits[0]
  const sessionHref = first ? `/sections/${first.sectionId}/study/smart` : '/subjects'
  const firstName = me?.user.name?.split(' ')[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Dzień dobry' : hour < 18 ? 'Dobry wieczór' : 'Dobry wieczór'
  const due = data.totals.dueToday
  const empty = data.totals.subjects === 0

  return (
    <div>
      <PageHeader
        title={`${greeting}${firstName ? `, ${firstName}` : ''}`}
        subtitle={empty ? 'Zacznij od pierwszego przedmiotu i wgraj notatki — resztą zajmie się system.' : due > 0 ? `${due} ${plural(due, 'pojęcie czeka', 'pojęcia czekają', 'pojęć czeka')} na powtórkę.` : 'Wszystko powtórzone. Możesz spokojnie wejść głębiej w materiał.'}
        actions={
          <div className="flex items-center gap-2">
            <AiBadge mode={data.ai.mode} />
            <Button variant="primary" onClick={() => navigate(empty ? '/subjects' : sessionHref)}>
              <Sparkles />
              {empty ? 'Dodaj przedmiot' : 'Sesja na dziś'}
            </Button>
          </div>
        }
      />

      {!empty && (
        <section className="relative mt-7 overflow-hidden rounded-[26px] bg-fg p-6 text-white shadow-float sm:p-7">
          <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-accent/30 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-24 right-24 size-56 rounded-full bg-success/15 blur-2xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-xl">
              <p className="flex items-center gap-1.5 text-[12.5px] font-medium uppercase tracking-wider text-white/55">
                <Target className="size-3.5" /> Plan na dziś
              </p>
              <h2 className="mt-2 text-[25px] font-semibold leading-tight tracking-[-0.02em] sm:text-[28px]">
                {due > 0 ? `${due} ${plural(due, 'pojęcie wymaga', 'pojęcia wymagają', 'pojęć wymaga')} uwagi` : 'Utrzymaj rytm jednym krótkim powtórzeniem'}
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-white/65">
                {data.totals.overdue > 0
                  ? `${data.totals.overdue} ${plural(data.totals.overdue, 'pojęcie jest', 'pojęcia są', 'pojęć jest')} po terminie. Sesja inteligentna ułoży je od najsłabszego ogniwa.`
                  : first
                    ? `Najpierw „${first.title}” z działu ${first.sectionName}. Pytania dobiorą się do poziomu opanowania.`
                    : 'Dodaj materiał do działu, a system rozbije go na atomowe pojęcia i zaplanuje powtórki.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-white/50">
                <span className="inline-flex items-center gap-1.5"><Flame className="size-3.5" /> {data.streak} {plural(data.streak, 'dzień', 'dni', 'dni')} z rzędu</span>
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5" /> {data.totals.mastered} opanowanych pojęć</span>
                {data.totals.accuracy !== null && <span className="inline-flex items-center gap-1.5"><TrendingUp className="size-3.5" /> średnio {data.totals.accuracy}% z odpowiedzi</span>}
              </div>
            </div>
            <Link to={sessionHref} className="group inline-flex h-12 items-center gap-2.5 rounded-control bg-white px-5 text-[14px] font-semibold text-fg transition-transform hover:-translate-y-0.5">
              {empty ? 'Zacznij naukę' : 'Rozpocznij sesję'}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </section>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Do powtórki dziś" value={data.totals.dueToday} note={data.totals.overdue > 0 ? `${data.totals.overdue} po terminie` : 'w tym nowe pojęcia'} tone={data.totals.dueToday > 0 ? 'accent' : 'success'} icon={<Clock className="size-4" />} />
        <StatTile label="Opanowane" value={data.totals.mastered} note={`z ${data.totals.approved} zatwierdzonych`} tone="success" icon={<CheckCircle2 className="size-4" />} />
        <StatTile label="Chwiejne" value={data.breakdown.shaky} note="wymagają wzmocnienia" tone="warning" icon={<Brain className="size-4" />} />
        <StatTile label="Pilne" value={data.breakdown.urgent} note="luki po błędach" tone="danger" icon={<AlertTriangle className="size-4" />} />
      </div>

      {empty ? (
        <div className="mt-8">
          <EmptyState
            icon={<BookOpen />}
            title="Twój pulpit jest jeszcze pusty"
            description="Utwórz przedmiot, dodaj dział i wklej notatki albo wgraj zdjęcie strony. AI zaproponuje pojęcia, a Ty je zatwierdzisz."
            action={
              <Button variant="primary" onClick={() => navigate('/subjects')}><Plus /> Utwórz pierwszy przedmiot</Button>
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_0.9fr]">
          <div className="min-w-0">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold">Mapa słabych punktów</h2>
                <p className="mt-0.5 text-[12.5px] text-muted">Opanowanie liczone z aktualnego stanu powtórek.</p>
              </div>
              <Link to="/subjects" className="text-[13px] font-medium text-accent">Wszystkie</Link>
            </div>

            <div className="mt-3 grid gap-2">
              {data.subjects.map((subject) => (
                <Link key={subject.id} to={`/subjects/${subject.id}`} className="group rounded-card bg-surface p-4 shadow-card transition-shadow hover:shadow-pop">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[12px] text-[13px] font-bold" style={{ background: `hsl(${subject.hue} 60% 93%)`, color: `hsl(${subject.hue} 45% 36%)` }}>
                      {subject.name[0]?.toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[14.5px] font-medium">{subject.name}</p>
                        {subject.dueCount > 0 && <span className="shrink-0 rounded-[7px] bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">{subject.dueCount} dziś</span>}
                      </div>
                      <p className="mt-0.5 text-[12px] text-faint">
                        {subject.sectionCount} {plural(subject.sectionCount, 'dział', 'działy', 'działów')} · {subject.unitCount} {plural(subject.unitCount, 'pojęcie', 'pojęcia', 'pojęć')}
                        {subject.examDate ? ` · egzamin ${daysLabel(Math.round((subject.examDate - Date.now()) / 86_400_000))}` : ''}
                      </p>
                    </div>
                    <span className="text-[15px] font-semibold tabular-nums">{subject.mastery}%</span>
                  </div>
                  <BreakdownBar breakdown={subject.breakdown} className="mt-3" />
                </Link>
              ))}
              <div className="rounded-card bg-surface px-4 py-3 shadow-card">
                <MasteryLegend breakdown={data.breakdown} />
              </div>
            </div>
          </div>

          <div className="grid content-start gap-5">
            {data.exams.length > 0 && (
              <Card className="p-4">
                <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
                  <CalendarClock className="size-4 text-faint" /> Najbliższe terminy
                </h2>
                <ul className="mt-3 grid gap-2.5">
                  {data.exams.slice(0, 3).map((exam) => (
                    <li key={`${exam.kind}-${exam.id}`} className="flex items-center gap-3">
                      <span className={`round grid size-9 shrink-0 place-items-center text-[11px] font-bold ${exam.daysLeft <= 3 ? 'bg-danger-soft text-danger' : exam.daysLeft <= 10 ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-muted'}`}>
                        {exam.daysLeft}d
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{exam.goal || exam.name}</p>
                        <p className="truncate text-[11.5px] text-faint">{exam.subjectName} · {daysLabel(exam.daysLeft)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[13.5px] font-semibold">Wymaga uwagi</h2>
                <span className="text-[11.5px] text-faint">{data.totals.drafts > 0 ? `${data.totals.drafts} szkiców` : ''}</span>
              </div>
              <ul className="-mx-1 mt-2 grid">
                {data.weakUnits.slice(0, 5).map((unit) => (
                  <li key={unit.id}>
                    <Link to={`/sections/${unit.sectionId}`} className="flex items-center gap-2.5 rounded-tile px-1 py-2 transition-colors hover:bg-surface-2">
                      <MasteryBadge level={unit.review.mastery} />
                      <span className="min-w-0 flex-1 truncate text-[13px]">{unit.title}</span>
                      <span className="shrink-0 text-[11px] text-faint">P{unit.priority}</span>
                    </Link>
                  </li>
                ))}
                {data.weakUnits.length === 0 && <li className="px-1 py-3 text-[13px] text-faint">Brak słabych punktów. Świetna robota.</li>}
              </ul>
            </Card>

            <Card className="p-4">
              <h2 className="text-[13.5px] font-semibold">Ostatnia aktywność</h2>
              <ul className="mt-2 grid gap-2.5">
                {data.recent.slice(0, 4).map((attempt) => (
                  <li key={attempt.id} className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-surface-2 text-muted">
                      <ModeIcon mode={attempt.mode} className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium">{attempt.unitTitle}</p>
                      <p className="text-[11px] text-faint">
                        {MODE_LABEL[attempt.mode]} · {attempt.score !== null ? `${attempt.score}%` : attempt.rating ? `ocena ${attempt.rating}/4` : 'zapisano'} · {relativeTime(attempt.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
                {data.recent.length === 0 && <li className="py-2 text-[13px] text-faint">Jeszcze brak prób — pierwsza sesja zaraz tu będzie.</li>}
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
