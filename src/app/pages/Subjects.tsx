import { BookOpen, CalendarClock, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'

import { BreakdownBar } from '../components/bits'
import { Button, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, useFieldId, useToast } from '../components/ui'
import { createSubject, useApiMutation, useSubjects } from '../lib/api'
import { daysLabel, fromDateInput, plural } from '../lib/format'
import type { Subject } from '../../shared/types'

export function Subjects() {
  const { data, isLoading } = useSubjects()
  const [creating, setCreating] = useState(false)
  const subjects = data?.items ?? []

  return (
    <div>
      <PageHeader
        title="Przedmioty"
        subtitle="Każdy przedmiot ma działy, własny cel i datę sprawdzianu — na tej podstawie system układa priorytety."
        actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus /> Nowy przedmiot</Button>}
      />

      <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-[190px] rounded-card" />)}
        {subjects.map((subject) => <SubjectCard key={subject.id} subject={subject} />)}
        {!isLoading && (
          <button type="button" onClick={() => setCreating(true)} className="flex min-h-[190px] flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-line-strong text-muted transition-colors hover:border-accent hover:text-accent">
            <Plus className="size-5" />
            <span className="text-[13.5px] font-medium">Nowy przedmiot</span>
          </button>
        )}
      </div>

      {!isLoading && subjects.length === 0 && (
        <div className="mt-6">
          <EmptyState icon={<BookOpen />} title="Brak przedmiotów" description="Zacznij od biologii, historii lub dowolnego tematu, którego się uczysz." />
        </div>
      )}

      <NewSubjectDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

function SubjectCard({ subject }: { subject: Subject }) {
  return (
    <Link to={`/subjects/${subject.id}`} className="group flex flex-col rounded-card bg-surface p-5 shadow-card transition-shadow hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 place-items-center rounded-[13px] text-[15px] font-bold" style={{ background: `hsl(${subject.hue} 60% 93%)`, color: `hsl(${subject.hue} 45% 36%)` }}>
          {subject.name[0]?.toUpperCase()}
        </span>
        <span className="text-[22px] font-bold tabular-nums tracking-tight">{subject.mastery}%</span>
      </div>
      <h2 className="mt-3 text-[16px] font-semibold tracking-tight">{subject.name}</h2>
      <p className="mt-0.5 line-clamp-2 min-h-[32px] text-[12.5px] leading-relaxed text-muted">{subject.description || 'Bez opisu'}</p>
      <div className="mt-auto pt-4">
        <BreakdownBar breakdown={subject.breakdown} />
        <div className="mt-2 flex items-center justify-between text-[11.5px] text-faint">
          <span>{subject.unitCount} {plural(subject.unitCount, 'pojęcie', 'pojęcia', 'pojęć')} · {subject.sectionCount} {plural(subject.sectionCount, 'dział', 'działy', 'działów')}</span>
          {subject.dueCount > 0 ? <span className="font-semibold text-accent">{subject.dueCount} dziś</span> : <span>na bieżąco</span>}
        </div>
        {subject.examDate && (
          <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-muted">
            <CalendarClock className="size-3.5" /> {subject.examGoal || 'Sprawdzian'} · {daysLabel(Math.round((subject.examDate - Date.now()) / 86_400_000))}
          </p>
        )}
      </div>
    </Link>
  )
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}
export function NewSubjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [form, setForm] = useState({ name: '', description: '', examGoal: '', examDate: '' })
  const create = useApiMutation(() => createSubject({ name: form.name, description: form.description, examGoal: form.examGoal, examDate: fromDateInput(form.examDate) }), ['subjects', 'dashboard'], {
    onSuccess: () => {
      toast('Przedmiot utworzony')
      setForm({ name: '', description: '', examGoal: '', examDate: '' })
      onClose()
    },
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    if (form.name.trim()) create.mutate(undefined)
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nowy przedmiot"
      description="Cel i data egzaminu podbiją priorytet słabych pojęć, gdy termin się zbliży."
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="primary" type="submit" form="new-subject" loading={create.isPending} disabled={!form.name.trim()}>Utwórz</Button>
        </>
      }
    >
      <form id="new-subject" onSubmit={submit} className="grid gap-4">
        <Field label="Nazwa">
          <FieldInput required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Biologia" />
        </Field>
        <Field label="Opis">
          <FieldInput value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Cytologia i transport przez błonę" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cel sprawdzianu">
            <FieldInput value={form.examGoal} onChange={(e) => setForm({ ...form, examGoal: e.target.value })} placeholder="Sprawdzian z cytologii" />
          </Field>
          <Field label="Data sprawdzianu">
            <FieldInput type="date" value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} />
          </Field>
        </div>
        {create.error && <p className="text-[12.5px] text-danger">{create.error.message}</p>}
      </form>
    </Dialog>
  )
}
