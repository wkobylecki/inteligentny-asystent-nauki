import { ArrowLeft, ArrowRight, CalendarClock, Check, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { BreakdownBar, ExamBadge, MasteryLegend } from '../components/bits'
import { Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, Menu, PageHeader, Skeleton, useFieldId, useToast } from '../components/ui'
import { createSection, deleteSubject, updateSubject, useApiMutation, useSubject } from '../lib/api'
import { daysLabel, fromDateInput, plural, toDateInput } from '../lib/format'
import type { SectionSummary } from '../../shared/types'

export function SubjectPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, isLoading } = useSubject(id)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const remove = useApiMutation(() => deleteSubject(id!), ['subjects', 'dashboard'], {
    onSuccess: () => {
      toast('Przedmiot usunięty')
      navigate('/subjects')
    },
  })

  if (isLoading || !data) {
    return <div className="grid gap-4"><Skeleton className="h-9 w-56" /><Skeleton className="h-40 rounded-card" /></div>
  }
  const { subject, sections, examDaysLeft } = data

  return (
    <div>
      <Link to="/subjects" className="inline-flex h-8 items-center gap-1.5 text-[13px] text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Przedmioty
      </Link>

      <PageHeader
        title={subject.name}
        subtitle={subject.description ?? undefined}
        actions={
          <>
            <Button onClick={() => setEditing(true)}><Pencil /> Edytuj</Button>
            <Menu
              trigger={<Button size="icon" aria-label="Więcej"><MoreHorizontal /></Button>}
              items={[{ label: 'Usuń przedmiot', icon: <Trash2 />, danger: true, onSelect: () => setDeleting(true) }]}
            />
          </>
        }
      />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-control bg-surface px-3 py-1.5 text-[13px] shadow-card">
          <span className="text-[17px] font-bold tabular-nums">{subject.mastery}%</span>
          <span className="text-muted">opanowane</span>
        </span>
        <span className="rounded-control bg-surface px-3 py-1.5 text-[13px] shadow-card">{subject.unitCount} {plural(subject.unitCount, 'pojęcie', 'pojęcia', 'pojęć')}</span>
        {subject.dueCount > 0 && <span className="rounded-control bg-accent-soft px-3 py-1.5 text-[13px] font-medium text-accent">{subject.dueCount} do powtórki</span>}
        {subject.examDate && <ExamBadge date={subject.examDate} goal={subject.examGoal} daysLeft={examDaysLeft} />}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[13.5px] font-semibold">Stan opanowania</h2>
              <p className="mt-0.5 text-[12px] text-muted">
                {sections.length} {plural(sections.length, 'dział', 'działy', 'działów')} ·{' '}
                {sections.reduce((n, s) => n + s.draftCount, 0) > 0 ? `${sections.reduce((n, s) => n + s.draftCount, 0)} szkiców do zatwierdzenia` : 'wszystkie pojęcia zatwierdzone'}
              </p>
            </div>
            <CalendarClock className="size-4 text-faint" />
          </div>
          <BreakdownBar breakdown={subject.breakdown} className="mt-3 h-2.5" />
          <div className="mt-2.5"><MasteryLegend breakdown={subject.breakdown} /></div>
        </Card>
        <Button variant="primary" onClick={() => setCreating(true)}><Plus /> Nowy dział</Button>
      </div>

      <h2 className="mt-8 text-[14px] font-semibold text-muted">Działy</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {sections.map((section) => <SectionCard key={section.id} section={section} />)}
        {sections.length === 0 && (
          <div className="sm:col-span-2">
            <EmptyState icon={<Plus />} title="Ten przedmiot nie ma jeszcze działów" description="Dział to jeden temat lub rozdział. W nim wgrywasz notatki i uczysz się pojęć." action={<Button variant="primary" onClick={() => setCreating(true)}><Plus /> Dodaj dział</Button>} />
          </div>
        )}
      </div>

      <NewSectionDialog open={creating} onClose={() => setCreating(false)} subjectId={subject.id} />
      <EditSubjectDialog open={editing} onClose={() => setEditing(false)} subject={subject} />
      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={() => remove.mutate(undefined)} loading={remove.isPending} title={`Usunąć ${subject.name}?`} description="Usunięte zostaną wszystkie działy, pojęcia, historia prób i harmonogram powtórek." confirmLabel="Usuń przedmiot" />
    </div>
  )
}

function SectionCard({ section }: { section: SectionSummary }) {
  return (
    <Link to={`/sections/${section.id}`} className="group rounded-card bg-surface p-4 shadow-card transition-shadow hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-medium">{section.name}</h3>
          <p className="mt-0.5 text-[12px] text-faint">
            {section.unitCount} {plural(section.unitCount, 'pojęcie', 'pojęcia', 'pojęć')}
            {section.draftCount > 0 && ` · ${section.draftCount} szkiców`}
          </p>
        </div>
        <span className="text-[16px] font-semibold tabular-nums">{section.mastery}%</span>
      </div>
      <BreakdownBar breakdown={section.breakdown} className="mt-3" />
      <div className="mt-2 flex items-center justify-between">
        {section.examDate ? <span className="text-[11.5px] text-warning">{section.examGoal || 'Sprawdzian'} · {daysLabel(Math.round((section.examDate - Date.now()) / 86_400_000))}</span> : <span className="text-[11.5px] text-faint">{section.dueCount > 0 ? `${section.dueCount} do powtórki` : 'bez terminu'}</span>}
        <ArrowRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
      </div>
    </Link>
  )
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}

function NewSectionDialog({ open, onClose, subjectId }: { open: boolean; onClose: () => void; subjectId: string }) {
  const toast = useToast()
  const [form, setForm] = useState({ name: '', examGoal: '', examDate: '' })
  const create = useApiMutation(() => createSection(subjectId, { name: form.name, examGoal: form.examGoal, examDate: fromDateInput(form.examDate) }), ['subject', 'subjects', 'dashboard'], {
    onSuccess: () => {
      toast('Dział utworzony')
      setForm({ name: '', examGoal: '', examDate: '' })
      onClose()
    },
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    if (form.name.trim()) create.mutate(undefined)
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nowy dział" description="Dział może mieć własny termin, który nadpisze datę całego przedmiotu w priorytetach." footer={
      <>
        <Button onClick={onClose}>Anuluj</Button>
        <Button variant="primary" type="submit" form="new-section" loading={create.isPending} disabled={!form.name.trim()}>Utwórz dział</Button>
      </>
    }>
      <form id="new-section" onSubmit={submit} className="grid gap-4">
        <Field label="Nazwa działu">
          <FieldInput required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Błona i transport" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cel sprawdzianu">
            <FieldInput value={form.examGoal} onChange={(e) => setForm({ ...form, examGoal: e.target.value })} placeholder="Dział 2" />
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

function EditSubjectDialog({ open, onClose, subject }: { open: boolean; onClose: () => void; subject: { id: string; name: string; description: string | null; examGoal: string | null; examDate: number | null } }) {
  const [form, setForm] = useState({ name: subject.name, description: subject.description ?? '', examGoal: subject.examGoal ?? '', examDate: toDateInput(subject.examDate) })
  const save = useApiMutation(() => updateSubject(subject.id, { ...form, examDate: fromDateInput(form.examDate) }), ['subject', 'subjects', 'dashboard'], { onSuccess: onClose })
  return (
    <Dialog open={open} onClose={onClose} title="Edytuj przedmiot" footer={
      <>
        <Button onClick={onClose}>Anuluj</Button>
        <Button variant="primary" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!form.name.trim()}><Check /> Zapisz</Button>
      </>
    }>
      <div className="grid gap-4">
        <Field label="Nazwa"><FieldInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Opis"><FieldInput value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cel sprawdzianu"><FieldInput value={form.examGoal} onChange={(e) => setForm({ ...form, examGoal: e.target.value })} /></Field>
          <Field label="Data sprawdzianu"><FieldInput type="date" value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} /></Field>
        </div>
        <p className="text-[12px] text-faint">Czyszczenie daty usuwa egzamin z priorytetów tego przedmiotu.</p>
      </div>
    </Dialog>
  )
}
