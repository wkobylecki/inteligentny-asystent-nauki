import { AlertTriangle, ArrowRight, CheckCircle2, Eye, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import { AiBadge, FeedbackPanel, MasteryBadge, ModeIcon, ScoreRing } from '../components/bits'
import { StudyFrame } from '../components/Shell'
import { Badge, Button, EmptyState, Spinner, Textarea } from '../components/ui'
import { rateUnit, recordSession, submitAnswer, useApiMutation, useQuestion, useQueue } from '../lib/api'
import { MODE_LABEL, plural } from '../lib/format'
import type { AttemptFeedback, StudyMode } from '../../shared/types'

const MODE_HEADER: Record<string, { title: string; hint: string }> = {
  flashcard: { title: 'Przypomnij sobie', hint: 'Najpierw odpowiedz w głowie, dopiero potem odsłoń.' },
  open: { title: 'Wyjaśnij mechanizm', hint: 'Pisz własnymi słowami. AI sprawdzi zrozumienie, nie dopasowanie słów.' },
  feynman: { title: 'Wyjaśnij od zera', hint: 'Wyobraź sobie kogoś bez wiedzy. Pomiń żargon albo go wytłumacz.' },
  smart: { title: 'Sesja inteligentna', hint: 'Tryb dobiera się do poziomu opanowania pojęcia.' },
}

export function Study() {
  const { sectionId, mode: rawMode = 'smart' } = useParams()
  const navigate = useNavigate()
  const { data, isLoading, error } = useQueue(sectionId, rawMode)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [answer, setAnswer] = useState('')
  const [feedback, setFeedback] = useState<{ value: AttemptFeedback; demo: boolean } | null>(null)
  const [results, setResults] = useState<{ score: number; mode: StudyMode }[]>([])
  const [finished, setFinished] = useState(false)
  const [itemStartedAt, setItemStartedAt] = useState(Date.now())
  const startedAt = useRef(Date.now())
  const recorded = useRef(false)

  const items = data?.items ?? []
  const item = items[index]
  const currentMode: StudyMode = item?.mode ?? 'flashcard'
  const needsQuestion = Boolean(item) && currentMode !== 'flashcard' && !feedback && !finished
  const questionQuery = useQuestion(item?.unit.id, currentMode === 'feynman' ? 'feynman' : 'open', needsQuestion)

  const rate = useApiMutation((input: { rating: number }) => rateUnit(item!.unit.id, input.rating, Date.now() - itemStartedAt), ['section', 'subject', 'dashboard'])
  const answerMutation = useApiMutation(
    (input: { answer: string }) =>
      submitAnswer(item!.unit.id, {
        mode: currentMode,
        question: questionQuery.data?.question ?? '',
        answer: input.answer,
        durationMs: Date.now() - itemStartedAt,
      }),
    ['section', 'subject', 'dashboard'],
    {
      onSuccess: (result) => {
        setFeedback({ value: result.feedback, demo: result.mode === 'demo' })
        setResults((prev) => [...prev, { score: result.feedback.score, mode: currentMode }])
      },
    },
  )

  const total = items.length
  const scoreSum = results.reduce((sum, result) => sum + result.score, 0)

  async function saveSession() {
    if (!sectionId || recorded.current || results.length === 0) return
    recorded.current = true
    try {
      await recordSession(sectionId, { mode: rawMode, items: results.length, scoreSum, durationMs: Date.now() - startedAt.current })
    } catch {
      recorded.current = false
    }
  }

  useEffect(() => {
    if (finished) void saveSession()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished])

  function advance() {
    if (index + 1 >= total) {
      setFinished(true)
      return
    }
    setIndex(index + 1)
    setRevealed(false)
    setAnswer('')
    setFeedback(null)
    setItemStartedAt(Date.now())
  }

  function rateAndAdvance(rating: number) {
    const score = rating === 4 ? 95 : rating === 3 ? 72 : rating === 2 ? 45 : 15
    setResults((prev) => [...prev, { score, mode: 'flashcard' }])
    rate.mutate({ rating })
    advance()
  }

  async function exit() {
    await saveSession()
    navigate(`/sections/${sectionId}`)
  }

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="text-center">
          <Spinner />
          <p className="mt-3 text-[13px] text-muted">Układam kolejkę według słabych punktów…</p>
        </div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <StudyFrame title="Sesja" onExit={() => navigate(`/sections/${sectionId}`)}>
        <EmptyState icon={<AlertTriangle />} title="Nie udało się rozpocząć sesji" description={error?.message} />
      </StudyFrame>
    )
  }

  if (total === 0) {
    return (
      <StudyFrame title={data.section.name} onExit={() => navigate(`/sections/${sectionId}`)}>
        <EmptyState
          icon={<CheckCircle2 />}
          title="Brak zatwierdzonych pojęć"
          description="Dodaj materiał i zatwierdź wygenerowane pojęcia, aby rozpocząć naukę."
          action={<Button variant="primary" onClick={() => navigate(`/sections/${sectionId}`)}>Wróć do działu</Button>}
        />
      </StudyFrame>
    )
  }

  if (finished) {
    const average = results.length ? Math.round(scoreSum / results.length) : 0
    return (
      <StudyFrame title={data.section.name} subtitle={MODE_LABEL[rawMode] ?? rawMode} progress={1} onExit={() => navigate(`/sections/${sectionId}`)}>
        <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center justify-center text-center">
          <ScoreRing score={average} size={148} />
          <h1 className="mt-6 text-[27px] font-bold tracking-[-0.02em]">{average >= 80 ? 'Mocna sesja' : average >= 55 ? 'Dobra robota' : 'To dopiero początek'}</h1>
          <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-muted">
            {results.length} {plural(results.length, 'pojęcie', 'pojęcia', 'pojęć')} sprawdzone. Harmonogram powtórek został zaktualizowany na podstawie Twoich odpowiedzi.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2 text-[12px] text-muted">
            <Badge tone="success">{results.filter((r) => r.score >= 75).length} opanowane</Badge>
            <Badge tone="warning">{results.filter((r) => r.score >= 45 && r.score < 75).length} chwiejne</Badge>
            <Badge tone="danger">{results.filter((r) => r.score < 45).length} do poprawy</Badge>
          </div>
          <div className="mt-7 grid w-full grid-cols-2 gap-2">
            <Button onClick={() => navigate(`/sections/${sectionId}`)}>Wróć do działu</Button>
            <Button variant="primary" onClick={() => window.location.reload()}>Jeszcze raz <ArrowRight /></Button>
          </div>
        </div>
      </StudyFrame>
    )
  }

  if (!item) return null
  const header = MODE_HEADER[rawMode] ?? MODE_HEADER.smart
  const remaining = total - index

  return (
    <StudyFrame
      title={`${data.section.subjectName} · ${data.section.name}`}
      subtitle={`${MODE_LABEL[currentMode]} · ${MODE_LABEL[rawMode] ?? ''}`}
      progress={index / total}
      onExit={() => void exit()}
      right={<span className="text-[12px] font-medium text-muted">{remaining} {plural(remaining, 'pojęcie', 'pojęcia', 'pojęć')}</span>}
    >
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-control bg-surface px-2.5 py-1 text-[12px] font-medium text-muted shadow-card">
            <ModeIcon mode={currentMode} className="size-3.5" />
            {MODE_LABEL[currentMode]}
          </span>
          <MasteryBadge level={item.unit.review.mastery} />
          {data.examDate && <Badge tone="warning">egzamin w tle</Badge>}
          {questionQuery.data?.mode === 'demo' && <AiBadge mode="demo" />}
        </div>

        {currentMode === 'flashcard' ? (
          <div className="mt-4 flex flex-1 flex-col">
            <div className="rounded-[26px] bg-surface p-6 shadow-card sm:p-8">
              <p className="text-[12px] font-medium uppercase tracking-wider text-faint">{header.title}</p>
              <h1 className="mt-3 text-balance text-[27px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">{item.unit.title}</h1>
              <p className="mt-2.5 text-[13.5px] text-muted">{header.hint}</p>

              {revealed ? (
                <div className="mt-6 grid gap-4 border-t border-line pt-5">
                  <Reveal label="Definicja" value={item.unit.definition} />
                  <Reveal label="Mechanizm" value={item.unit.mechanism} />
                  <Reveal label="Przykład" value={item.unit.example} />
                  <Reveal label="Typowy błąd" value={item.unit.commonPitfall} />
                </div>
              ) : (
                <div className="mt-8 grid place-items-center rounded-[18px] border border-dashed border-line-strong py-12">
                  <button type="button" onClick={() => setRevealed(true)} className="inline-flex items-center gap-2 rounded-control bg-fg px-5 py-3 text-[14px] font-medium text-white transition-transform hover:-translate-y-0.5">
                    <Eye className="size-4" /> Pokaż odpowiedź
                  </button>
                </div>
              )}
            </div>

            {revealed && (
              <div className="mt-4">
                <p className="mb-2 text-center text-[12.5px] font-medium text-muted">Jak dobrze to umiesz?</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <RatingButton onClick={() => rateAndAdvance(1)} tone="danger" title="Nie umiem" hint="wróci jutro" />
                  <RatingButton onClick={() => rateAndAdvance(2)} tone="warning" title="Zgadłem / słabo" hint="krótka przerwa" />
                  <RatingButton onClick={() => rateAndAdvance(3)} tone="info" title="Umiem z wahaniem" hint="3 dni" />
                  <RatingButton onClick={() => rateAndAdvance(4)} tone="success" title="Umiem pewnie" hint="dłuższa przerwa" />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 flex flex-1 flex-col">
            <div className="rounded-[26px] bg-surface p-6 shadow-card sm:p-7">
              <p className="flex items-center gap-1.5 text-[12px] font-medium uppercase tracking-wider text-faint">
                <Sparkles className="size-3.5" /> {header.title}
              </p>
              {questionQuery.isLoading ? (
                <div className="mt-6 flex items-center gap-2 text-[13.5px] text-muted"><Loader2 className="size-4 animate-spin" /> AI układa pytanie do tego pojęcia…</div>
              ) : questionQuery.error ? (
                <div className="mt-4 rounded-control bg-danger-soft p-3 text-[13px] text-danger">{questionQuery.error.message}</div>
              ) : (
                <h1 className="mt-3 text-balance text-[21px] font-semibold leading-snug tracking-[-0.01em] sm:text-[24px]">{questionQuery.data?.question}</h1>
              )}
              <p className="mt-2 text-[12.5px] text-muted">{header.hint}</p>

              {feedback ? (
                <div className="mt-5">
                  <div className="rounded-control bg-surface-2 px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Twoja odpowiedź</p>
                    <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed">{answer}</p>
                  </div>
                </div>
              ) : (
                <div className="mt-5">
                  <Textarea
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder={currentMode === 'feynman' ? 'Wyjaśnij od podstaw: co to jest, dlaczego tak działa, jaki przykład to pokazuje…' : 'Napisz, jak rozumiesz mechanizm, i poprzyj go przykładem…'}
                    className="min-h-[150px] text-[14px] leading-relaxed"
                    autoFocus
                  />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11.5px] text-faint">{answer.trim().split(/\s+/).filter(Boolean).length} słów · nie musi być idealnie, ważne jest rozumowanie</span>
                    <Button
                      variant="primary"
                      onClick={() => answerMutation.mutate({ answer })}
                      loading={answerMutation.isPending}
                      disabled={answer.trim().length < 3 || questionQuery.isLoading}
                    >
                      Sprawdź odpowiedź
                    </Button>
                  </div>
                  {answerMutation.error && <p className="mt-2 text-[12.5px] text-danger">{answerMutation.error.message}</p>}
                </div>
              )}
            </div>

            {feedback && (
              <div className="mt-4">
                <FeedbackPanel feedback={feedback.value} demo={feedback.demo} />
                <div className="mt-4 flex justify-end">
                  <Button variant="primary" onClick={advance}>{index + 1 >= total ? 'Zobacz podsumowanie' : 'Następne pojęcie'} <ArrowRight /></Button>
                </div>
              </div>
            )}
          </div>
        )}

        {rate.error && <p className="mt-3 text-center text-[12.5px] text-danger">{rate.error.message}</p>}
      </div>
    </StudyFrame>
  )
}

function Reveal({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
      <p className="mt-1 text-[14px] leading-relaxed">{value || '—'}</p>
    </div>
  )
}

function RatingButton({ onClick, tone, title, hint }: { onClick: () => void; tone: 'danger' | 'warning' | 'info' | 'success'; title: string; hint: string }) {
  const classes = {
    danger: 'hover:border-danger hover:bg-danger-soft hover:text-danger',
    warning: 'hover:border-warning hover:bg-warning-soft hover:text-warning',
    info: 'hover:border-info hover:bg-info-soft hover:text-info',
    success: 'hover:border-success hover:bg-success-soft hover:text-success',
  }
  return (
    <button type="button" onClick={onClick} className={`rounded-control border border-line-strong bg-surface px-3 py-3 text-left transition-colors ${classes[tone]}`}>
      <span className="block text-[13px] font-semibold">{title}</span>
      <span className="mt-0.5 block text-[11px] text-faint">{hint}</span>
    </button>
  )
}
