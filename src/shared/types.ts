// Types shared by the Worker (src/worker) and the app (src/app).

export const BRAND = 'Lumen'

export type MasteryLevel = 'new' | 'shaky' | 'solid' | 'urgent'
export type StudyMode = 'flashcard' | 'open' | 'feynman'
export type SmartMode = StudyMode | 'smart'
export type UnitStatus = 'draft' | 'approved'
export type AiMode = 'live' | 'demo'

export interface MasteryBreakdown {
  new: number
  shaky: number
  solid: number
  urgent: number
}

export interface ReviewState {
  ease: number
  intervalDays: number
  repetitions: number
  lapses: number
  mastery: MasteryLevel
  nextReviewAt: number | null
  lastReviewedAt: number | null
}

export interface Subject {
  id: string
  name: string
  description: string | null
  hue: number
  examGoal: string | null
  examDate: number | null
  sectionCount: number
  unitCount: number
  dueCount: number
  mastery: number
  breakdown: MasteryBreakdown
  createdAt: number
  updatedAt: number
}

export interface SectionSummary {
  id: string
  subjectId: string
  name: string
  description: string | null
  examGoal: string | null
  examDate: number | null
  unitCount: number
  draftCount: number
  dueCount: number
  mastery: number
  breakdown: MasteryBreakdown
  lastStudiedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface KnowledgeUnit {
  id: string
  sectionId: string
  title: string
  definition: string
  mechanism: string
  example: string
  commonPitfall: string
  status: UnitStatus
  review: ReviewState
  priority: number
  createdAt: number
  updatedAt: number
}

export interface AttemptFeedback {
  score: number
  status: 'correct' | 'partial' | 'incorrect'
  whatWasRight: string
  missingOrWrong: string
  stepByStep: string[]
  followUpQuestion: string
}

export interface Attempt {
  id: string
  unitId: string
  unitTitle?: string
  mode: StudyMode | 'flashcard'
  question: string
  answer: string
  rating: number | null
  score: number | null
  status: string | null
  feedback: AttemptFeedback | null
  durationMs: number
  createdAt: number
}

export interface SectionDetail {
  section: SectionSummary & { subjectName: string; subjectHue: number }
  units: KnowledgeUnit[]
  materials: { id: string; title: string; sourceType: 'text' | 'image'; chars: number; createdAt: number }[]
  attempts: Attempt[]
}

export interface QueueItem {
  unit: KnowledgeUnit
  mode: StudyMode
}

export interface Question {
  question: string
  expectedPoints: string[]
  mode: AiMode
}

export interface Dashboard {
  ai: { mode: AiMode; model: string | null }
  streak: number
  totals: {
    subjects: number
    sections: number
    units: number
    approved: number
    drafts: number
    dueToday: number
    overdue: number
    mastered: number
    accuracy: number | null
  }
  breakdown: MasteryBreakdown
  subjects: Subject[]
  weakUnits: (KnowledgeUnit & { sectionName: string; subjectName: string; subjectHue: number })[]
  exams: { id: string; kind: 'subject' | 'section'; name: string; subjectName: string; goal: string | null; date: number; daysLeft: number; weakUnits: number }[]
  recent: Attempt[]
}

export interface Me {
  user: { sub: string; name?: string; email?: string; picture?: string }
  streak: number
  seeded: boolean
  capabilities: {
    database: boolean
    files: boolean
    auth: 'freebuff' | 'development'
    ai: { mode: AiMode; model: string | null }
  }
}

export interface StudySessionSummary {
  id: string
  sectionId: string | null
  sectionName?: string
  mode: SmartMode
  items: number
  scoreSum: number
  durationMs: number
  createdAt: number
}
