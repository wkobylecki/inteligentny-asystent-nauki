import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type {
  Attempt,
  AttemptFeedback,
  Dashboard,
  Me,
  Question,
  QueueItem,
  SectionDetail,
  SectionSummary,
  StudyMode,
  Subject,
  UnitStatus,
} from '../../shared/types'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...rest,
    headers: {
      accept: 'application/json',
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(rest.headers ?? {}),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  if (!response.ok) {
    let message = response.statusText
    let code: string | undefined
    try {
      const body = (await response.json()) as { error?: string; message?: string }
      message = body.message ?? body.error ?? message
      code = body.error
    } catch {
      /* no body */
    }
    throw new ApiError(response.status, message, code)
  }
  return (await response.json()) as T
}

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), retry: false, staleTime: 60_000 })
}

export function useDashboard() {
  return useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') })
}

export function useSubjects() {
  return useQuery({ queryKey: ['subjects'], queryFn: () => api<{ items: Subject[] }>('/subjects') })
}

export function useSubject(id: string | undefined) {
  return useQuery({
    queryKey: ['subject', id],
    queryFn: () => api<{ subject: Subject; sections: SectionSummary[]; examDaysLeft: number | null }>(`/subjects/${id}`),
    enabled: Boolean(id),
  })
}

export function useSection(id: string | undefined) {
  return useQuery({
    queryKey: ['section', id],
    queryFn: () => api<SectionDetail>(`/sections/${id}`),
    enabled: Boolean(id),
  })
}

export function useQueue(sectionId: string | undefined, mode: string) {
  return useQuery({
    queryKey: ['queue', sectionId, mode],
    queryFn: () => api<{ items: QueueItem[]; section: { id: string; name: string; subjectName: string }; examDate: number | null }>(`/sections/${sectionId}/queue?mode=${mode}&limit=12`),
    enabled: Boolean(sectionId),
    staleTime: Infinity,
    refetchOnMount: false,
  })
}

export function useQuestion(unitId: string | undefined, mode: 'open' | 'feynman', enabled: boolean) {
  return useQuery({
    queryKey: ['question', unitId, mode],
    queryFn: () => api<Question>(`/units/${unitId}/question`, { method: 'POST', json: { mode } }),
    enabled: Boolean(unitId) && enabled,
    staleTime: Infinity,
    refetchOnMount: false,
    retry: false,
  })
}

export function useInvalidate() {
  const client = useQueryClient()
  return (...keys: string[]) => Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: [key] })))
}

export function useApiMutation<TInput, TResult>(
  run: (input: TInput) => Promise<TResult>,
  invalidates: string[],
  options?: { onSuccess?: (result: TResult, input: TInput) => void },
) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: run,
    onSuccess: async (result, input) => {
      await invalidate(...invalidates)
      options?.onSuccess?.(result, input)
    },
  })
}

export const createSubject = (input: { name: string; description?: string; examGoal?: string; examDate?: number | null }) =>
  api<{ subject: Subject }>('/subjects', { method: 'POST', json: input })

export const updateSubject = (id: string, input: Record<string, unknown>) => api(`/subjects/${id}`, { method: 'PATCH', json: input })
export const deleteSubject = (id: string) => api(`/subjects/${id}`, { method: 'DELETE' })

export const createSection = (subjectId: string, input: { name: string; examGoal?: string; examDate?: number | null }) =>
  api<{ section: SectionSummary }>(`/subjects/${subjectId}/sections`, { method: 'POST', json: input })

export const updateSection = (id: string, input: Record<string, unknown>) => api(`/sections/${id}`, { method: 'PATCH', json: input })
export const deleteSection = (id: string) => api(`/sections/${id}`, { method: 'DELETE' })

export const importMaterial = (sectionId: string, input: { text: string; title?: string; sourceType?: 'text' | 'image' }) =>
  api<{ added: number; mode: 'live' | 'demo' }>(`/sections/${sectionId}/import`, { method: 'POST', json: input })

export const extractImage = (image: string) => api<{ text: string; mode: 'live' | 'demo' }>('/ai/vision', { method: 'POST', json: { image } })

export const approveUnits = (sectionId: string, ids?: string[]) =>
  api<{ approved: number }>(`/sections/${sectionId}/approve`, { method: 'POST', json: { ids } })

export const createUnit = (sectionId: string, input: Record<string, unknown>) => api<{ id: string }>(`/sections/${sectionId}/units`, { method: 'POST', json: input })

export const updateUnit = (id: string, input: Partial<Record<string, string>> & { status?: UnitStatus }) =>
  api(`/units/${id}`, { method: 'PATCH', json: input })

export const deleteUnit = (id: string) => api(`/units/${id}`, { method: 'DELETE' })

export const rateUnit = (id: string, rating: number, durationMs: number) =>
  api<{ review: { intervalDays: number; mastery: string; nextReviewAt: number | null } }>(`/units/${id}/review`, {
    method: 'POST',
    json: { rating, durationMs },
  })

export const submitAnswer = (id: string, input: { mode: StudyMode; question: string; answer: string; durationMs: number }) =>
  api<{ feedback: AttemptFeedback; review: { intervalDays: number; mastery: string; nextReviewAt: number | null }; mode: 'live' | 'demo' }>(
    `/units/${id}/attempt`,
    { method: 'POST', json: input },
  )

export const recordSession = (sectionId: string, input: { mode: string; items: number; scoreSum: number; durationMs: number }) =>
  api<{ id: string }>(`/sections/${sectionId}/sessions`, { method: 'POST', json: input })

export type SectionAttempt = Attempt
