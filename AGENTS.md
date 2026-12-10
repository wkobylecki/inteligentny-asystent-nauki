# AGENTS.md — instrukcje dla agentów AI pracujących nad Lumenem

Ten plik jest źródłem prawdy o architekturze, konwencjach i granicach odpowiedzialności w repozytorium. Przeczytaj go przed zmianą kodu. Nie zastępuj go ogólnymi założeniami.

## 1. Czym jest ten projekt

Lumen to aplikacja do aktywnego uczenia się i powtórek. Użytkownik tworzy przedmioty i działy, importuje notatki (tekst lub zdjęcie), zatwierdza wygenerowane atomowe pojęcia, a następnie uczy się ich w trzech trybach. System diagnozuje luki i planuje powtórki SM-2 pod datę egzaminu.

**Nie zmieniaj produktu w chatbot ani w prosty generator fiszek „pytanie–odpowiedź”.** Najważniejsze wyróżniki to: feedback diagnostyczny, deterministyczny harmonogram i priorytety egzaminacyjne.

## 2. Twarda zasada: determinizm oddzielony od AI

| Warstwa | Pliki | Odpowiada za |
| --- | --- | --- |
| Deterministyczna | `src/worker/scheduler.ts`, `db.ts`, `routes/*` | daty, interwały, ease, mastery, kolejność, statystyki, historia, walidacja |
| AI | `src/worker/ai.ts` | ekstrakcja pojęć, OCR, pytania, ocena semantyczna, wyjaśnienie |

Zakazy:

- AI nie może zwracać ani zapisywać `next_review_at`, `ease`, `interval`, priorytetu ani kolejności kolejki.
- AI nie może bezpośrednio zapisywać do bazy. Zawsze: odpowiedź → normalizacja w `ai.ts` → walidacja w route → zapis.
- Nie dodawaj wywołań AI do ścieżki fiszek z samooceną. Tryb 1 musi działać natychmiast i offline.
- Nie zmieniaj wzorów SM-2 „na oko” bez testu w `tests/scheduler.test.ts`.

## 3. Stack i uruchomienie

- React 19 + TypeScript (strict) + Tailwind CSS 4 + Vite.
- Hono na Cloudflare Workers; lokalnie `@cloudflare/vite-plugin` + D1 (Miniflare).
- D1 = SQLite. Brak ORM i brak runnera migracji: schemat w `db.ts` tworzony idempotentnie przy pierwszym żądaniu.
- `bun run dev` (127.0.0.1:5173), `bun run typecheck`, `bun test tests`, `bun run build`.
- Node nie jest wymagany. Skrypty używają Bun.

## 4. Schemat bazy

Źródło: tablica `SCHEMA` w `src/worker/db.ts`.

- `subjects(id, owner_sub, name, description, hue, exam_goal, exam_date, created_at, updated_at)`
- `sections(id, owner_sub, subject_id, name, description, exam_goal, exam_date, created_at, updated_at)`
- `materials(id, owner_sub, section_id, title, source_type, content, created_at)`
- `units(id, owner_sub, section_id, title, definition, mechanism, example, common_pitfall, status, created_at, updated_at)`
- `review_states(unit_id PK, owner_sub, section_id, ease, interval_days, repetitions, lapses, mastery, next_review_at, last_reviewed_at, created_at)`
- `attempts(id, owner_sub, section_id, unit_id, mode, question, answer, rating, score, status, feedback JSON, duration_ms, created_at)`
- `study_sessions(id, owner_sub, section_id, mode, items, score_sum, duration_ms, created_at)` — nazwa celowo z prefiksem, by nie kolidować ze starymi tabelami lokalnej bazy
- `users(owner_sub PK, seeded_at, created_at)`

Zasady:

1. Nowe tabele/kolumny dodawaj **na końcu** `SCHEMA` przez `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`. Nie modyfikuj istniejących deklaracji po wdrożeniu.
2. Każda tabela domenowa ma `owner_sub`; każde zapytanie musi je filtrować.
3. Daty to milisekundy epoch (`INTEGER`). Dni powtórek liczone od lokalnej północy (`startOfDay`).
4. `mastery` dopuszczalne wartości: `new`, `shaky`, `solid`, `urgent`.
5. Status pojęcia: `draft` albo `approved`. Tylko `approved` wchodzi do nauki.
6. Feedback AI zapisuj jako JSON w `attempts.feedback`; nie normalizuj go do kolumn.

## 5. Scheduler — niezmienniki

`src/worker/scheduler.ts` jest czysty (bez I/O). Zmiana wymaga testu.

- Mapowanie samooceny: 1→q1, 2→q3, 3→q4, 4→q5. Ocena AI 0–100 → q = round(score/20).
- q < 3: reps 0, interval 1 dzień, lapses+1, ease −0.2 (min 1.3).
- q ≥ 3: reps+1; interval 1 → 3 → round(interval × ease), cap 180 dni; ease wg SM-2, zakres [1.3, 3.0].
- `solid` dopiero przy q ≥ 4, reps ≥ 2, interval ≥ 3. Błąd (q ≤ 1) → `urgent`.
- Priorytet: baza mastery + zaległość + bonus egzaminacyjny (14 dni, większy dla słabych).
- Tryb sesji inteligentnej: `modeFor()` — nie duplikuj tej logiki w UI ani w promptach.

## 6. Warstwa AI

`src/worker/ai.ts` jest jedynym miejscem komunikacji z modelem.

- Endpoint: OpenAI-compatible `/chat/completions` z `response_format: json_schema`; fallback do `json_object` przy 400 związanym ze schematem.
- Każdy prompt: system po polsku, konkretny, bez wstępów; dane użytkownika trafiają wyłącznie do treści `user`.
- Schematy i limity:
  - `extractUnits`: 3–12 jednostek × 5 pól; przycinanie do 24.
  - `makeQuestion`: `question` + `expected_points` (3–6).
  - `evaluateAnswer`: `score` 0–100, `status` enum, `what_was_right`, `missing_or_wrong`, `step_by_step_explanation[]`, `follow_up_question`.
  - `extractTextFromImage`: jedno pole `text`, model vision.
- Zawsze normalizuj odpowiedź przed użyciem: `clean()` (trim + limit), `clamp()`, dozwolone enumy. Nie ufaj typom z JSON.
- Błędy AI zwracaj jako `AiError` → route mapuje na 502/503 z komunikatem. Nie loguj klucza ani pełnej odpowiedzi użytkownika.
- Tryb demo (`aiMode(env) === 'demo'`) musi pozostać w pełni funkcjonalny dla ekstrakcji, pytań i oceny. OCR może być niedostępne, ale musi zwrócić jasny komunikat.
- Nowe pola w schemacie = aktualizacja `FEEDBACK_SCHEMA`/`UNIT_SCHEMA`, normalizatora, typu w `src/shared/types.ts`, UI w `FeedbackPanel` i testu.

## 7. API i bezpieczeństwo

- Routing: `src/worker/index.ts`; wszystkie `/api/*` przechodzą przez `requireUser` i `requireDb`.
- Mutacje: `requireUser` egzekwuje same-origin. Nie dodawaj wyjątków.
- Każde zapytanie: `WHERE owner_sub = ?`. Nie przyjmuj `owner_sub` ani identyfikatorów własności z ciała żądania.
- Nie ufaj `sectionId`/`unitId` z klienta: najpierw sprawdź własność.
- Odpowiedzi API: `privateJson` (`Cache-Control: private, no-store`).
- Sekrety wyłącznie przez env: `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_VISION_MODEL`. Nigdy do kodu klienta, logów, README ani commitów.
- Waliduj długości wejścia (materiał 30–30 000 znaków, odpowiedź 3–6000, obraz ≤ 8 MB, dozwolone MIME).
- OCR nie zapisuje zdjęcia — wysyła data URL do modelu. Nie dodawaj R2 dla obrazów bez potrzeby.

## 8. Frontend

- UI jest po polsku; identyfikatory, typy i komentarze w kodzie po angielsku.
- Styl: tokeny w `src/styles.css` (`bg`, `surface`, `line`, `fg`, `accent`, `success`, `warning`, `danger`). Dark mode nadpisuje te same zmienne przez `html[data-theme='dark']`. Nie wpisuj kolorów hex w komponentach.
- Komponenty bazowe: `src/app/components/ui.tsx` (Button, Dialog, Field, Badge…). Nie twórz równoległego systemu komponentów.
- Wskaźniki i feedback: `src/app/components/bits.tsx`.
- Dane przez TanStack Query i hooki z `src/app/lib/api.ts`. Po mutacji unieważniaj właściwe klucze: `section`, `subject`, `subjects`, `dashboard`.
- Pola formularzy: używaj `Field` + helper `FieldInput`/`FieldTextarea` z `useFieldId()`.
- Nie dodawaj nowych zależności bez wyraźnej potrzeby; stack jest celowo lekki.
- Dostępność: przyciski ikon mają `aria-label`, dialogi mają `role="dialog"` i zamykanie Escape (zapewnia `Dialog`).

## 9. Konwencje kodu

- TypeScript strict; bez `any` w nowym kodzie. Brak nieużywanych importów (`noUnusedLocals`).
- Funkcje pomocnicze trzymaj blisko użycia; logikę współdzieloną w `src/shared` lub `scheduler.ts`.
- Nazwy tabel/kolumn: snake_case; API i typy: camelCase.
- Komentarze wyjaśniają **dlaczego**, nie powtarzają kodu.
- Nie „naprawiaj” błędów przez `@ts-ignore`, `as any` ani wyłączanie testów.

## 10. Workflow commitowania

Pracuj przyrostowo, po każdym logicznym etapie:

1. Sprawdź `git status` i `git diff`.
2. Upewnij się, że `bun run typecheck` i `bun test tests` przechodzą (dla zmian w schedulerze/AI — obowiązkowo).
3. Commit Conventional Commits, np.:
   - `feat: add exam-aware priority to review queue`
   - `fix: scope unit attempts to owner`
   - `docs: document structured output schemas`
   - `refactor: extract feedback normalisation`
4. Nie commituj `.dev.vars`, `.env`, `node_modules`, `dist`, `.wrangler`.
5. Nie pushuj bez zgody użytkownika; remote GitHub wymaga jego danych.

## 11. Jak rozbudowywać

- **Nowy tryb nauki**: dodaj wartość do `StudyMode`, mapowanie w `scheduler.modeFor`, prompt w `ai.ts`, endpoint (jeśli potrzebny), obsługę w `Study.tsx`, etykietę w `format.ts`, test.
- **Nowe pole pojęcia**: schemat DB (nowa kolumna), `UNIT_SCHEMA`, normalizator, mapper `mapUnit`, typ `KnowledgeUnit`, formularz i widok szczegółów, seed.
- **Nowa metryka pulpitu**: agregacja SQL w `routes/dashboard.ts`, typ `Dashboard`, kafelek w `Dashboard.tsx`. Nie licz statystyk po stronie klienta, jeśli mają być spójne.
- **Zmiana priorytetów**: tylko `scheduler.priorityOf` + test. Nie modyfikuj kolejności w route.
- **Integracja innego modelu**: zachowaj interfejs funkcji w `ai.ts`; podmień transport i mapowanie schematów. Demo fallback musi zostać.

## 12. Checklist przed oddaniem zmiany

- [ ] `bun run typecheck` bez błędów
- [ ] `bun test tests` zielone (nowe zachowanie schedulerа/AI ma test)
- [ ] `bun run build` przechodzi
- [ ] Każde nowe zapytanie SQL filtruje `owner_sub`
- [ ] AI nie zapisuje stanu harmonogramu
- [ ] Tryb demo nadal działa bez klucza
- [ ] UI sprawdzony w jasnym i ciemnym motywie oraz na wąskim ekranie
- [ ] Historia Git opisuje zmianę, bez sekretów
