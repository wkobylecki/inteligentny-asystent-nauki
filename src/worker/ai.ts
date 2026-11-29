// The only place that talks to a language model. Every task forces a JSON
// schema (Structured Outputs) and every response is normalised here before it
// reaches the database, so a malformed answer can never corrupt review state.
//
// Without OPENAI_API_KEY the same interface is served by a deterministic demo
// engine: extraction splits notes into atoms, questions are templated from the
// unit, and grading uses keyword coverage. It is deliberately labelled as demo
// in the UI so nobody mistakes it for a real assessment.

import { daysUntil } from './scheduler'
import type { Env } from './env'
import type { AttemptFeedback, AiMode, KnowledgeUnit, StudyMode } from '../shared/types'

export interface AiUnitInput {
  title: string
  definition: string
  mechanism: string
  example: string
  commonPitfall: string
}

export interface AiQuestion {
  question: string
  expectedPoints: string[]
}

export class AiError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message)
  }
}

export function aiMode(env: Env): AiMode {
  return env.OPENAI_API_KEY ? 'live' : 'demo'
}

export function aiModel(env: Env): string | null {
  return env.OPENAI_API_KEY ? env.OPENAI_MODEL || 'gpt-4o-mini' : null
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const clean = (value: unknown, max = 1200): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

type JsonSchema = Record<string, unknown>

async function chatJson<T>(env: Env, options: { name: string; schema: JsonSchema; messages: unknown[]; model?: string; maxTokens?: number }): Promise<T> {
  if (!env.OPENAI_API_KEY) throw new AiError('No AI key configured.', 503)
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const model = options.model || env.OPENAI_MODEL || 'gpt-4o-mini'
  const payload = {
    model,
    messages: options.messages,
    temperature: 0.2,
    max_tokens: options.maxTokens ?? 3000,
    response_format: {
      type: 'json_schema',
      json_schema: { name: options.name, strict: true, schema: options.schema },
    },
  }

  const send = (body: unknown) =>
    fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    })

  let response: Response
  try {
    response = await send(payload)
    // Some OpenAI-compatible endpoints support JSON mode but not json_schema.
    if (response.status === 400) {
      const detail = await response.text()
      if (!/response_format|json_schema|schema/i.test(detail)) throw new AiError(`AI request failed (${response.status}).`)
      response = await send({ ...payload, response_format: { type: 'json_object' } })
    }
  } catch (error) {
    if (error instanceof AiError) throw error
    throw new AiError('The AI service could not be reached.')
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    console.error('AI request failed', response.status, detail.slice(0, 500))
    throw new AiError(response.status === 401 ? 'The AI key was rejected. Check OPENAI_API_KEY.' : `The AI service returned ${response.status}.`, 502)
  }

  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  const content = data.choices?.[0]?.message?.content
  if (!content) throw new AiError('The AI service returned an empty answer.')
  try {
    return JSON.parse(content) as T
  } catch {
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(content.slice(start, end + 1)) as T
      } catch {
        /* fall through */
      }
    }
    throw new AiError('The AI answer was not valid JSON.')
  }
}

const UNIT_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['units'],
  properties: {
    units: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'definition', 'mechanism', 'example', 'common_pitfall'],
        properties: {
          title: { type: 'string' },
          definition: { type: 'string' },
          mechanism: { type: 'string' },
          example: { type: 'string' },
          common_pitfall: { type: 'string' },
        },
      },
    },
  },
}

export async function extractUnits(env: Env, material: string): Promise<{ units: AiUnitInput[]; mode: AiMode }> {
  if (aiMode(env) === 'demo') return { units: demoExtract(material), mode: 'demo' }
  const data = await chatJson<{ units?: Record<string, unknown>[] }>(env, {
    name: 'knowledge_units',
    schema: UNIT_SCHEMA,
    messages: [
      {
        role: 'system',
        content:
          'Jesteś ekspertem od dydaktyki. Dziel materiał na atomowe jednostki wiedzy (pojęcia). Każde pojęcie musi być samodzielne i na tyle małe, by dało się je opanować w jednej powtórce. Nie wymyślaj faktów spoza materiału; jeśli czegoś brakuje, napisz krótko, co trzeba uzupełnić. Pisz po polsku, konkretnie, bez wstępów. Zwróć 3–12 jednostek. Pola: title (krótka nazwa), definition (zwięzłe wyjaśnienie), mechanism (jak i dlaczego działa, przyczyna–skutek), example (konkretny przykład), common_pitfall (najczęstszy błąd lub mylone pojęcie).',
      },
      { role: 'user', content: `Materiał źródłowy:\n\n${material.slice(0, 24_000)}` },
    ],
  })
  const units = (Array.isArray(data.units) ? data.units : []).map(normalizeUnit).filter((u) => u.title && u.definition)
  if (units.length === 0) throw new AiError('The AI did not return any usable concepts. Try a longer material.')
  return { units: units.slice(0, 24), mode: 'live' }
}

const QUESTION_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['question', 'expected_points'],
  properties: {
    question: { type: 'string' },
    expected_points: { type: 'array', items: { type: 'string' } },
  },
}

const MODE_STYLE: Record<Exclude<StudyMode, 'flashcard'>, string> = {
  open:
    'Zadaj pytanie otwarte typu „dlaczego / porównaj / co by się stało, gdyby…”, które sprawdza rozumienie mechanizmu, a nie odtwarzanie definicji. Wymagaj uzasadnienia przyczynowo-skutkowego.',
  feynman:
    'Zadaj polecenie w duchu techniki Feynmana: użytkownik ma wyjaśnić pojęcie od zera własnymi słowami, tak jakby tłumaczył je osobie bez wiedzy. Polecenie ma wymagać pełnego łańcucha rozumowania.',
}

export async function makeQuestion(env: Env, unit: KnowledgeUnit, mode: Exclude<StudyMode, 'flashcard'>): Promise<{ question: AiQuestion; mode: AiMode }> {
  if (aiMode(env) === 'demo') return { question: demoQuestion(unit, mode), mode: 'demo' }
  const data = await chatJson<{ question?: unknown; expected_points?: unknown }>(env, {
    name: 'study_question',
    schema: QUESTION_SCHEMA,
    messages: [
      {
        role: 'system',
        content: `Jesteś wymagającym, ale życzliwym egzaminatorem. ${MODE_STYLE[mode]} Pytanie ma dotyczyć wyłącznie podanego pojęcia. Nie zdradzaj odpowiedzi w pytaniu. expected_points to 3–5 krótkich punktów, których musi dotknąć dobra odpowiedź. Pisz po polsku.`,
      },
      {
        role: 'user',
        content: JSON.stringify({
          title: unit.title,
          definition: unit.definition,
          mechanism: unit.mechanism,
          example: unit.example,
          common_pitfall: unit.commonPitfall,
        }),
      },
    ],
  })
  return {
    question: {
      question: clean(data.question, 600),
      expectedPoints: (Array.isArray(data.expected_points) ? data.expected_points : []).map((p) => clean(p, 300)).filter(Boolean).slice(0, 6),
    },
    mode: 'live',
  }
}

const FEEDBACK_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['score', 'status', 'what_was_right', 'missing_or_wrong', 'step_by_step_explanation', 'follow_up_question'],
  properties: {
    score: { type: 'integer', minimum: 0, maximum: 100 },
    status: { type: 'string', enum: ['correct', 'partial', 'incorrect'] },
    what_was_right: { type: 'string' },
    missing_or_wrong: { type: 'string' },
    step_by_step_explanation: { type: 'array', items: { type: 'string' } },
    follow_up_question: { type: 'string' },
  },
}

export async function evaluateAnswer(
  env: Env,
  unit: KnowledgeUnit,
  question: string,
  answer: string,
  mode: Exclude<StudyMode, 'flashcard'>,
): Promise<{ feedback: AttemptFeedback; mode: AiMode }> {
  if (aiMode(env) === 'demo') return { feedback: demoEvaluate(unit, answer, mode), mode: 'demo' }
  const data = await chatJson<Record<string, unknown>>(env, {
    name: 'answer_feedback',
    schema: FEEDBACK_SCHEMA,
    messages: [
      {
        role: 'system',
        content:
          'Jesteś precyzyjnym diagnostą wiedzy. Oceń odpowiedź ucznia wyłącznie względem podanego pojęcia i pytania. Score 0–100 ma odzwierciedlać zrozumienie, nie długość. what_was_right: konkretnie co było poprawne (jeśli nic, napisz to wprost). missing_or_wrong: dokładnie wskaż luki logiczne, skróty myślowe, pomylone pojęcia. step_by_step_explanation: 2–5 krótkich kroków prowadzących do pełnej odpowiedzi, bez lania wody. follow_up_question: jedno krótkie pytanie kontrolne sprawdzające poprawkę. Pisz po polsku, zwracaj się bezpośrednio do ucznia.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          tryb: mode,
          pytanie: question,
          odpowiedz_ucznia: answer,
          pojecie: {
            title: unit.title,
            definition: unit.definition,
            mechanism: unit.mechanism,
            example: unit.example,
            common_pitfall: unit.commonPitfall,
          },
        }),
      },
    ],
  })
  return {
    feedback: {
      score: clamp(Math.round(Number(data.score) || 0), 0, 100),
      status: data.status === 'correct' || data.status === 'incorrect' ? data.status : 'partial',
      whatWasRight: clean(data.what_was_right),
      missingOrWrong: clean(data.missing_or_wrong),
      stepByStep: normalizeSteps(data.step_by_step_explanation),
      followUpQuestion: clean(data.follow_up_question, 500),
    },
    mode: 'live',
  }
}

const VISION_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['text'],
  properties: { text: { type: 'string' } },
}

export async function extractTextFromImage(env: Env, dataUrl: string): Promise<{ text: string; mode: AiMode }> {
  if (aiMode(env) === 'demo') {
    throw new AiError('OCR requires an AI key. Add OPENAI_API_KEY (with a vision model) or paste the text instead.', 503)
  }
  const data = await chatJson<{ text?: unknown }>(env, {
    name: 'page_text',
    schema: VISION_SCHEMA,
    model: env.OPENAI_VISION_MODEL || env.OPENAI_MODEL || 'gpt-4o-mini',
    maxTokens: 4000,
    messages: [
      {
        role: 'system',
        content:
          'Odczytaj cały tekst ze zdjęcia strony podręcznika lub notatek. Zachowaj strukturę: nagłówki, listy, wzory. Nie dodawaj komentarzy ani nie streszczaj. Jeśli fragment jest nieczytelny, zaznacz to jako [nieczytelne]. Zwróć wyłącznie tekst w polu text.',
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Przepisz tekst z tego zdjęcia.' },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
  })
  const text = clean(data.text, 24_000)
  if (!text) throw new AiError('No readable text was found on the image.')
  return { text, mode: 'live' }
}

// --- normalisation -------------------------------------------------------

function normalizeUnit(raw: Record<string, unknown>): AiUnitInput {
  return {
    title: clean(raw.title, 160),
    definition: clean(raw.definition, 2000),
    mechanism: clean(raw.mechanism, 2000),
    example: clean(raw.example, 2000),
    commonPitfall: clean(raw.common_pitfall ?? raw.commonPitfall, 2000),
  }
}

function normalizeSteps(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((step) => clean(step, 600)).filter(Boolean).slice(0, 8)
  if (typeof value === 'string') return value.split(/\n+/).map((s) => s.replace(/^\d+[.)]\s*/, '').trim()).filter(Boolean).slice(0, 8)
  return []
}

// --- deterministic demo engine ------------------------------------------

const STOPWORDS = new Set(
  'jest są było była być oraz albo lub ale że się nie tak jak dla przez przy tym tymi tego tej te ten ta to i w z na do od po za pod nad bez już tylko także czy który która które którzy gdy jeśli więc bo ponieważ dlatego między niż bardzo może mogą musi mają ma'.split(
    /\s+/,
  ),
)

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-ząćęłńóśźż0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOPWORDS.has(word))
}

function sentenceList(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20)
}

function demoExtract(material: string): AiUnitInput[] {
  const cleaned = material.replace(/\r/g, '').trim()
  const pairs: { title: string; definition: string }[] = []
  for (const line of cleaned.split('\n')) {
    const candidate = line.replace(/^[-*•\d.)\s]+/, '').trim()
    const bold = candidate.match(/^\*\*(.+?)\*\*\s*[–—:-]+\s*(.+)$/)
    const plain = candidate.match(/^([^:–—]{3,90})\s*[–—:]\s+(.{15,})$/)
    const match = bold ?? plain
    if (match) pairs.push({ title: match[1].trim(), definition: match[2].trim() })
  }

  const units: AiUnitInput[] = []
  if (pairs.length >= 2) {
    for (const pair of pairs.slice(0, 10)) {
      units.push(buildDemoUnit(pair.title, pair.definition))
    }
    return units
  }

  const sentences = sentenceList(cleaned)
  if (sentences.length === 0) return [buildDemoUnit('Nowe pojęcie', cleaned.slice(0, 800))]
  const groups: string[][] = []
  for (let i = 0; i < sentences.length && groups.length < 8; i += 2) {
    groups.push(sentences.slice(i, i + 2))
  }
  return groups.map((group, index) => {
    const definition = group.join(' ')
    const words = definition.split(/\s+/).slice(0, 6).join(' ')
    const title = words.replace(/[.,;:!?]+$/, '') + (index === 0 ? '' : '')
    return buildDemoUnit(title || `Pojęcie ${index + 1}`, definition)
  })
}

function buildDemoUnit(title: string, definition: string): AiUnitInput {
  const sentences = definition.split(/(?<=[.!?])\s+/).filter(Boolean)
  const causal = sentences.find((s) => /ponieważ|dlatego|powoduje|prowadzi do|w efekcie|dzięki|aby|gdy|jeśli/i.test(s))
  const indexed = sentences.find((s) => /np\.|na przykład|przykład/i.test(s))
  return {
    title: title.slice(0, 120),
    definition: definition.slice(0, 900),
    mechanism:
      causal?.slice(0, 700) ||
      'Mechanizm nie został opisany wprost w materiale. Uzupełnij go po weryfikacji: jaka przyczyna prowadzi do jakiego skutku?',
    example:
      indexed?.slice(0, 700) ||
      `Zastosuj pojęcie „${title.slice(0, 60)}” do własnego, konkretnego przykładu i sprawdź, czy przewidujesz skutek.`,
    commonPitfall:
      'Tryb demo: sprawdź, czy nie mylisz tego pojęcia z sąsiednim zagadnieniem z materiału, i dopisz najczęstszy błąd przed zatwierdzeniem.',
  }
}

function demoQuestion(unit: KnowledgeUnit, mode: Exclude<StudyMode, 'flashcard'>): AiQuestion {
  const points = [
    unit.definition,
    unit.mechanism,
    unit.example,
    unit.commonPitfall ? `Unikaj: ${unit.commonPitfall}` : '',
  ].filter(Boolean)
  if (mode === 'feynman') {
    return {
      question: `Wyjaśnij pojęcie „${unit.title}” osobie, która nie wie o nim nic. Poprowadź ją od podstaw: co to jest, dlaczego działa w ten sposób i podaj jeden konkretny przykład. Wskaż też, gdzie łatwo się pomylić.`,
      expectedPoints: points.map((p) => p.slice(0, 240)),
    }
  }
  return {
    question: `Dlaczego „${unit.title}” działa właśnie w ten sposób? Wyjaśnij mechanizm przyczynowo-skutkowy i zilustruj go przykładem.`,
    expectedPoints: points.map((p) => p.slice(0, 240)),
  }
}

function keywordMatches(expected: string[], answerTokens: string[]): string[] {
  const matched: string[] = []
  for (const keyword of expected) {
    // Polish inflection: compare the first four letters of longer words so
    // "błonę/błona" and "roztworu/roztworze" still count as the same concept.
    const stem = keyword.slice(0, 4)
    if (answerTokens.some((token) => token === keyword || (stem.length >= 4 && token.startsWith(stem)))) matched.push(keyword)
  }
  return matched
}

const isPlaceholder = (text: string) => /^(Mechanizm nie został|Zastosuj pojęcie|Tryb demo)/.test(text.trim())

function demoEvaluate(unit: KnowledgeUnit, answer: string, mode: Exclude<StudyMode, 'flashcard'>): AttemptFeedback {
  // Placeholder scaffolding generated by demo extraction must not dilute the
  // keyword reference; grade against the real definition, mechanism and example.
  const reference = [unit.title, unit.definition, isPlaceholder(unit.mechanism) ? '' : unit.mechanism, isPlaceholder(unit.example) ? '' : unit.example]
    .filter(Boolean)
    .join(' ')
  const expected = [...new Set(tokens(reference))].slice(0, 30)
  const answerTokens = tokens(answer)
  const matched = keywordMatches(expected, answerTokens)
  const missing = expected.filter((word) => !matched.includes(word)).slice(0, 10)
  const coverage = expected.length ? matched.length / expected.length : 0
  const wordCount = answer.split(/\s+/).filter(Boolean).length
  const causal = /ponieważ|dlatego|bo |dzięki|prowadzi|skutk|w efekcie|aby|gdy/i.test(answer) ? 8 : 0
  const example = /np\.|na przykład|przykład|tak jak/i.test(answer) ? 7 : 0
  let score = Math.round(clamp(coverage * 75 + causal + example + Math.min(10, wordCount / 5), 0, 100))
  if (wordCount < 12) score = Math.min(score, 40)
  if (wordCount < 5) score = Math.min(score, 20)
  const status = score >= 75 ? 'correct' : score >= 45 ? 'partial' : 'incorrect'

  const whatWasRight =
    matched.length > 0
      ? `Ująłeś kluczowe elementy: ${matched.slice(0, 7).join(', ')}.`
      : 'Odpowiedź nie zawiera jeszcze żadnego z kluczowych pojęć z materiału — trudno wskazać poprawny fragment.'

  const structureNote = wordCount < 12 ? ' Odpowiedź jest bardzo krótka, więc nie pokazuje całego rozumowania.' : ''
  const missingOrWrong = missing.length
    ? `Brakuje odniesienia do: ${missing.slice(0, 7).join(', ')}.${structureNote} Porównaj z wyjaśnieniem poniżej i sprawdź, czy nie pominąłeś ogniwa przyczynowego.`
    : `Trudno wskazać lukę pojęciową, ale sprawdź, czy odpowiedź wyjaśnia przyczynowo-skutkowo, a nie tylko wymienia nazwy.${structureNote}`

  const stepByStep = [
    `Zacznij od definicji: ${unit.definition}`,
    `Dodaj mechanizm: ${unit.mechanism}`,
    `Zakończ przykładem: ${unit.example}`,
  ]
  if (unit.commonPitfall) stepByStep.push(`Unikaj typowego błędu: ${unit.commonPitfall}`)

  return {
    score,
    status,
    whatWasRight,
    missingOrWrong,
    stepByStep,
    followUpQuestion:
      mode === 'feynman'
        ? `Wyjaśnij w jednym zdaniu, co by się stało, gdyby zabrakło kluczowego warunku w „${unit.title}”.`
        : `Dlaczego „${unit.title}” nie działałoby bez opisanego mechanizmu? Odpowiedz jednym zdaniem.`,
  }
}

/** Small helper used by the UI to describe exam proximity in one place. */
export function examDaysLabel(date: number | null): string | null {
  const days = daysUntil(date)
  if (days === null) return null
  if (days < 0) return 'po terminie'
  if (days === 0) return 'dziś'
  if (days === 1) return 'jutro'
  return `za ${days} dni`
}
