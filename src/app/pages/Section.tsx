import { AlertTriangle, ArrowLeft, Brain, Camera, Check, ChevronDown, FileText, Layers, Lightbulb, Loader2, Pencil, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'

import { AiBadge, BreakdownBar, ExamBadge, MasteryBadge, MasteryLegend } from '../components/bits'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, PageHeader, Skeleton, Textarea, useFieldId, useToast } from '../components/ui'
import {
  approveUnits,
  createUnit,
  deleteUnit,
  extractImage,
  importMaterial,
  updateUnit,
  useApiMutation,
  useMe,
  useSection,
} from '../lib/api'
import { dueLabel, plural, relativeTime } from '../lib/format'
import type { KnowledgeUnit } from '../../shared/types'

const modes = [
  { key: 'smart', label: 'Sesja inteligentna', detail: 'Miks fiszek, pytań i Feynmana dobrany do słabych punktów', icon: Sparkles },
  { key: 'flashcard', label: 'Fiszki z samooceną', detail: 'Aktywne przypominanie, ocena 1–4, bez czekania na AI', icon: Layers },
  { key: 'open', label: 'Pytania „dlaczego / porównaj”', detail: 'Odpowiedź własnymi słowami i diagnoza luk', icon: Brain },
  { key: 'feynman', label: 'Wyjaśnij swoimi słowami', detail: 'Technika Feynmana: kompletność i spójność logiczna', icon: Lightbulb },
] as const

export function SectionPage() {
  const { id } = useParams()
  const toast = useToast()
  const { data, isLoading, error } = useSection(id)
  const { data: me } = useMe()
  const [importOpen, setImportOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [editing, setEditing] = useState<KnowledgeUnit | null>(null)
  const [deleting, setDeleting] = useState<KnowledgeUnit | null>(null)

  const approve = useApiMutation(() => approveUnits(id!), ['section', 'subject', 'dashboard'], {
    onSuccess: (result) => toast(`${result.approved} ${plural(result.approved, 'pojęcie zatwierdzone', 'pojęcia zatwierdzone', 'pojęć zatwierdzonych')}`),
  })
  const removeUnit = useApiMutation(() => deleteUnit(deleting!.id), ['section', 'subject', 'dashboard'], {
    onSuccess: () => {
      toast('Pojęcie usunięte')
      setDeleting(null)
    },
  })

  if (isLoading || !data) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-80 rounded-card" />
      </div>
    )
  }
  if (error) return <EmptyState icon={<AlertTriangle />} title="Nie udało się wczytać działu" description={error.message} />

  const { section, units, materials } = data
  const approved = units.filter((unit) => unit.status === 'approved')
  const drafts = units.filter((unit) => unit.status === 'draft')
  const canStudy = approved.length > 0

  return (
    <div>
      <Link to={`/subjects/${section.subjectId}`} className="inline-flex h-8 items-center gap-1.5 text-[13px] text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> {section.subjectName}
      </Link>

      <PageHeader
        title={section.name}
        subtitle={section.description ?? `${approved.length} ${plural(approved.length, 'pojęcie', 'pojęcia', 'pojęć')} w kolejce powtórek`}
        actions={
          <>
            <Button onClick={() => setAddOpen(true)}><Plus /> Pojęcie</Button>
            <Button variant="primary" onClick={() => setImportOpen(true)}><Upload /> Importuj materiał</Button>
          </>
        }
      />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-control bg-surface px-3 py-1.5 text-[13px] shadow-card">
          <span className="text-[17px] font-bold tabular-nums">{section.mastery}%</span><span className="text-muted">opanowane</span>
        </span>
        {section.examDate && <ExamBadge date={section.examDate} goal={section.examGoal} />}
        {section.draftCount > 0 && <Badge tone="warning">{section.draftCount} szkiców do zatwierdzenia</Badge>}
        {me && <AiBadge mode={me.capabilities.ai.mode} />}
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-[1fr_1.6fr]">
        <Card className="p-4">
          <h2 className="text-[13.5px] font-semibold">Rozkład opanowania</h2>
          <BreakdownBar breakdown={section.breakdown} className="mt-3 h-2.5" />
          <div className="mt-2.5"><MasteryLegend breakdown={section.breakdown} /></div>
          {section.lastStudiedAt && <p className="mt-3 text-[11.5px] text-faint">Ostatnia sesja {relativeTime(section.lastStudiedAt)}</p>}
        </Card>

        <div className="grid gap-2 sm:grid-cols-2">
          {modes.map(({ key, label, detail, icon: Icon }) => (
            <Link
              key={key}
              to={canStudy ? `/sections/${section.id}/study/${key}` : '#'}
              aria-disabled={!canStudy}
              onClick={(event) => !canStudy && event.preventDefault()}
              className={`group flex min-h-[86px] items-start gap-3 rounded-card bg-surface p-3.5 shadow-card transition-[box-shadow,transform] ${canStudy ? 'hover:-translate-y-0.5 hover:shadow-pop' : 'pointer-events-none opacity-55'}`}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent"><Icon className="size-4" /></span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold leading-tight">{label}</span>
                <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{canStudy ? detail : 'Najpierw dodaj i zatwierdź pojęcia'}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>

      {drafts.length > 0 && (
        <section className="mt-8 rounded-card border border-warning/30 bg-warning-soft/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Sparkles className="size-4 text-warning" /> AI zaproponowało {drafts.length} {plural(drafts.length, 'pojęcie', 'pojęcia', 'pojęć')}</h2>
              <p className="mt-0.5 text-[12.5px] text-muted">Sprawdź i popraw, zanim wejdą do harmonogramu powtórek.</p>
            </div>
            <Button variant="primary" onClick={() => approve.mutate(undefined)} loading={approve.isPending}><Check /> Zatwierdź wszystkie</Button>
          </div>
          <div className="mt-3 grid gap-2">
            {drafts.map((unit) => (
              <UnitRow key={unit.id} unit={unit} onEdit={() => setEditing(unit)} onDelete={() => setDeleting(unit)} onApprove={() => approve.mutate(undefined)} />
            ))}
          </div>
        </section>
      )}

      <div className="mt-8 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold">Pojęcia</h2>
          <p className="mt-0.5 text-[12px] text-muted">Atomowa wiedza z Twoich materiałów. Kliknij, aby zobaczyć pełny opis.</p>
        </div>
        <span className="text-[12px] text-faint">{approved.length} aktywnych</span>
      </div>

      <div className="mt-3 grid gap-2">
        {approved.map((unit) => (
          <UnitRow key={unit.id} unit={unit} onEdit={() => setEditing(unit)} onDelete={() => setDeleting(unit)} />
        ))}
        {approved.length === 0 && (
          <EmptyState
            icon={<FileText />}
            title="Brak zatwierdzonych pojęć"
            description="Wklej notatki albo wgraj zdjęcie strony. AI podzieli materiał na małe jednostki wiedzy."
            action={<Button variant="primary" onClick={() => setImportOpen(true)}><Upload /> Importuj materiał</Button>}
          />
        )}
      </div>

      {materials.length > 0 && (
        <>
          <h2 className="mt-8 text-[14px] font-semibold">Materiały źródłowe</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {materials.map((material) => (
              <li key={material.id} className="flex items-center gap-2.5 rounded-control bg-surface px-3.5 py-2.5 shadow-card">
                {material.sourceType === 'image' ? <Camera className="size-4 text-faint" /> : <FileText className="size-4 text-faint" />}
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{material.title}</span>
                <span className="shrink-0 text-[11px] text-faint">{material.chars.toLocaleString('pl-PL')} znaków</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} sectionId={section.id} aiMode={me?.capabilities.ai.mode ?? 'demo'} />
      <UnitDialog open={addOpen} onClose={() => setAddOpen(false)} sectionId={section.id} />
      <UnitDialog open={Boolean(editing)} onClose={() => setEditing(null)} sectionId={section.id} unit={editing} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => removeUnit.mutate(undefined)}
        loading={removeUnit.isPending}
        title={`Usunąć „${deleting?.title ?? ''}”?`}
        description="Pojęcie zniknie razem z historią prób i harmonogramem powtórek."
        confirmLabel="Usuń pojęcie"
      />
    </div>
  )
}

function UnitRow({ unit, onEdit, onDelete, onApprove }: { unit: KnowledgeUnit; onEdit: () => void; onDelete: () => void; onApprove?: () => void }) {
  const [open, setOpen] = useState(false)
  const due = dueLabel(unit.review.nextReviewAt)
  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen((value) => !value)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-muted"><ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-medium leading-snug">{unit.title}</span>
              {unit.status === 'draft' ? <Badge tone="warning">Szkic</Badge> : <MasteryBadge level={unit.review.mastery} />}
              <span className="text-[11px] text-faint">{due.label}</span>
            </span>
            {!open && <span className="mt-0.5 block truncate text-[12.5px] text-muted">{unit.definition}</span>}
          </span>
          <span className="hidden shrink-0 text-[11px] text-faint sm:block">priorytet {unit.priority}</span>
        </button>
        <div className="flex shrink-0 items-center gap-0.5">
          {onApprove && (
            <button type="button" onClick={onApprove} aria-label="Zatwierdź" className="grid size-8 place-items-center rounded-tile text-faint hover:bg-success-soft hover:text-success"><Check className="size-4" /></button>
          )}
          <button type="button" onClick={onEdit} aria-label="Edytuj" className="grid size-8 place-items-center rounded-tile text-faint hover:bg-surface-2 hover:text-fg"><Pencil className="size-4" /></button>
          <button type="button" onClick={onDelete} aria-label="Usuń" className="grid size-8 place-items-center rounded-tile text-faint hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" /></button>
        </div>
      </div>
      {open && (
        <div className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2">
          <Detail label="Definicja" value={unit.definition} />
          <Detail label="Mechanizm (jak i dlaczego)" value={unit.mechanism} />
          <Detail label="Przykład" value={unit.example} />
          <Detail label="Typowy błąd / mylone pojęcie" value={unit.commonPitfall} />
          <div className="text-[11.5px] text-faint sm:col-span-2">
            Powtórka: {unit.review.intervalDays} {plural(unit.review.intervalDays, 'dzień', 'dni', 'dni')} · ease {unit.review.ease.toFixed(2)} · serie {unit.review.repetitions} · pomyłki {unit.review.lapses}
          </div>
        </div>
      )}
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
      <p className="mt-1 text-[13px] leading-relaxed">{value || '—'}</p>
    </div>
  )
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}
function FieldTextarea(props: React.ComponentPropsWithoutRef<typeof Textarea>) {
  const id = useFieldId()
  return <Textarea id={id} {...props} />
}

function ImportDialog({ open, onClose, sectionId, aiMode }: { open: boolean; onClose: () => void; sectionId: string; aiMode: 'live' | 'demo' }) {
  const toast = useToast()
  const [tab, setTab] = useState<'text' | 'image'>('text')
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [image, setImage] = useState<string | null>(null)
  const [ocrLoading, setOcrLoading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const importMutation = useApiMutation(
    () => importMaterial(sectionId, { text, title, sourceType: tab }),
    ['section', 'subject', 'dashboard'],
    {
      onSuccess: (result) => {
        toast(`${result.added} ${plural(result.added, 'pojęcie dodane', 'pojęcia dodane', 'pojęć dodanych')} jako szkice`)
        setText('')
        setTitle('')
        setImage(null)
        onClose()
      },
    },
  )

  async function readImage(file: File) {
    if (file.size > 8 * 1024 * 1024) {
      toast('Zdjęcie jest za duże (limit 8 MB)', 'danger')
      return
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Nie udało się odczytać pliku.'))
      reader.readAsDataURL(file)
    })
    setImage(dataUrl)
    if (aiMode === 'demo') return
    setOcrLoading(true)
    try {
      const result = await extractImage(dataUrl)
      setText(result.text)
      toast('Tekst odczytany ze zdjęcia')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'OCR nie powiódł się', 'danger')
    } finally {
      setOcrLoading(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (text.trim().length >= 30) importMutation.mutate(undefined)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Importuj materiał"
      description="AI rozbije tekst na atomowe pojęcia. Nic nie wejdzie do nauki bez Twojego zatwierdzenia."
      width={620}
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="primary" type="submit" form="import-material" loading={importMutation.isPending} disabled={text.trim().length < 30}>
            <Sparkles /> Wyodrębnij pojęcia
          </Button>
        </>
      }
    >
      <form id="import-material" onSubmit={submit} className="grid gap-4">
        <div className="grid h-9 grid-cols-2 rounded-control bg-surface-2 p-1 text-[12.5px] font-medium">
          <button type="button" onClick={() => setTab('text')} className={`rounded-[10px] transition-colors ${tab === 'text' ? 'bg-surface shadow-card' : 'text-muted'}`}>Wklej notatki</button>
          <button type="button" onClick={() => setTab('image')} className={`rounded-[10px] transition-colors ${tab === 'image' ? 'bg-surface shadow-card' : 'text-muted'}`}>Zdjęcie strony</button>
        </div>

        <Field label="Tytuł materiału (opcjonalnie)">
          <FieldInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Notatki z lekcji — błona komórkowa" />
        </Field>

        {tab === 'image' && (
          <div className="rounded-control border border-dashed border-line-strong p-3">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void readImage(file)
                e.target.value = ''
              }}
            />
            <div className="flex items-center gap-3">
              {image ? <img src={image} alt="Podgląd zdjęcia" className="h-20 w-24 rounded-[10px] object-cover" /> : <span className="grid size-12 place-items-center rounded-[12px] bg-surface-2 text-faint"><Camera className="size-5" /></span>}
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-medium">{image ? 'Zdjęcie wczytane' : 'Zdjęcie notatek lub strony podręcznika'}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  {aiMode === 'live' ? 'Tekst zostanie odczytany przez model vision i wpisany poniżej.' : 'Tryb demo nie ma OCR. Wklej tekst ręcznie poniżej.'}
                </p>
              </div>
              <Button type="button" size="sm" onClick={() => fileRef.current?.click()} loading={ocrLoading}>
                {ocrLoading ? 'Odczytuję…' : image ? 'Zmień' : 'Wybierz'}
              </Button>
            </div>
          </div>
        )}

        <Field label="Materiał źródłowy" hint={`${text.trim().length.toLocaleString('pl-PL')} znaków · minimum 30 · limit 30 000`}>
          <FieldTextarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-h-[200px] text-[13px] leading-relaxed"
            placeholder={'Wklej notatki, fragment podręcznika lub listę pojęć.\n\nWskazówka: „Pojęcie — wyjaśnienie” w osobnych liniach daje najlepszy podział już w trybie demo.'}
          />
        </Field>
        {importMutation.error && <p className="text-[12.5px] text-danger">{importMutation.error.message}</p>}
        <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-faint">
          <Loader2 className={`mt-0.5 size-3.5 shrink-0 ${importMutation.isPending ? 'animate-spin' : 'opacity-0'}`} />
          Każde pojęcie dostanie definicję, mechanizm, przykład i typowy błąd. Zatwierdzasz je dopiero po przejrzeniu.
        </p>
      </form>
    </Dialog>
  )
}

function UnitDialog({ open, onClose, sectionId, unit }: { open: boolean; onClose: () => void; sectionId: string; unit?: KnowledgeUnit | null }) {
  const toast = useToast()
  const initial = {
    title: unit?.title ?? '',
    definition: unit?.definition ?? '',
    mechanism: unit?.mechanism ?? '',
    example: unit?.example ?? '',
    commonPitfall: unit?.commonPitfall ?? '',
  }
  const [form, setForm] = useState(initial)
  const [loadedFor, setLoadedFor] = useState<string | null>(unit?.id ?? null)
  if (unit && loadedFor !== unit.id) {
    setForm(initial)
    setLoadedFor(unit.id)
  }
  const save = useApiMutation(
    () => (unit ? updateUnit(unit.id, form) : createUnit(sectionId, { ...form, status: 'approved' })),
    ['section', 'subject', 'dashboard'],
    {
      onSuccess: () => {
        toast(unit ? 'Pojęcie zapisane' : 'Pojęcie dodane')
        onClose()
      },
    },
  )
  function submit(event: FormEvent) {
    event.preventDefault()
    if (form.title.trim() && form.definition.trim()) save.mutate(undefined)
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={unit ? 'Edytuj pojęcie' : 'Nowe pojęcie'}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="primary" type="submit" form="unit-form" loading={save.isPending} disabled={!form.title.trim() || !form.definition.trim()}>Zapisz</Button>
        </>
      }
    >
      <form id="unit-form" onSubmit={submit} className="grid gap-4">
        <Field label="Nazwa pojęcia"><FieldInput required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label="Definicja"><FieldTextarea value={form.definition} onChange={(e) => setForm({ ...form, definition: e.target.value })} /></Field>
        <Field label="Mechanizm — jak i dlaczego działa" hint="Przyczyna → skutek. To pole napędza pytania otwarte.">
          <FieldTextarea value={form.mechanism} onChange={(e) => setForm({ ...form, mechanism: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Przykład"><FieldTextarea value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} className="min-h-[72px]" /></Field>
          <Field label="Typowy błąd"><FieldTextarea value={form.commonPitfall} onChange={(e) => setForm({ ...form, commonPitfall: e.target.value })} className="min-h-[72px]" /></Field>
        </div>
        {save.error && <p className="text-[12.5px] text-danger">{save.error.message}</p>}
      </form>
    </Dialog>
  )
}
