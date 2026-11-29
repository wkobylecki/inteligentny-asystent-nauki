# Lumen — Inteligentny Asystent Nauki i Powtórek

Lumen nie jest chatbotem ani generatorem fiszek „pytanie–odpowiedź”. To system, który **sprawdza zrozumienie**, **diagnozuje konkretne luki w rozumowaniu** i **układa powtórki pod realną datę sprawdzianu**.

Materiał wrzucony przez użytkownika (tekst lub zdjęcie notatek) jest rozbijany na **atomowe jednostki wiedzy**: definicję, mechanizm przyczynowo-skutkowy, przykład i typowy błąd. Użytkownik uczy się ich w trzech trybach, a każda odpowiedź — również błędna — kończy się ustrukturyzowaną diagnozą i konkretnym planem poprawy.

---

## Co robi aplikacja i jaki problem rozwiązuje

Typowa nauka z fiszek nagradza rozpoznawanie, nie rozumienie. Lumen odwraca tę zależność:

| Problem | Rozwiązanie w Lumenie |
| --- | --- |
| „Znam, bo widziałem odpowiedź” | Fiszki wymagają aktywnego przypomnienia i samooceny 1–4. |
| Odtwarzanie definicji bez rozumienia | Pytania otwarte „dlaczego / porównaj” sprawdzają mechanizm i zależności. |
| Iluzja kompetencji (technika Feynmana) | Tryb „wyjaśnij od zera” ocenia spójność, kompletność i pominięte kroki. |
| Brak informacji, co poprawić | Feedback AI: wynik, co było dobre, gdzie jest luka, wyjaśnienie krok po kroku i pytanie kontrolne. |
| Powtórki w losowych odstępach | SM-2 z `ease`, `interval`, `repetitions` i poziomami opanowania. |
| Nauka „wszystkiego” przed sprawdzianem | Priorytet zależny od daty egzaminu: słabe pojęcia wypierają opanowane. |
| Nie wiadomo, od czego zacząć | Mapa słabych punktów i przycisk „Sesja na dziś”. |

### Zasada architektoniczna: determinizm ≠ AI

- **Kod i SQLite (D1)**: stan pojęć, harmonogram, `next_review_at`, `ease_factor`, `interval`, poziomy opanowania, priorytety egzaminacyjne, statystyki i historia prób.
- **Model językowy**: ekstrakcja pojęć z materiału, OCR/vision, generowanie pytań otwartych, semantyczna ocena odpowiedzi i wyjaśnienie błędów.

AI nigdy nie zapisuje daty powtórki ani nie decyduje o kolejności kolejki. Zwraca wyłącznie jakość odpowiedzi (0–100), którą deterministyczny scheduler mapuje na SM-2.

---

## Funkcje — status

### Zrobione

- **Przedmioty → działy → pojęcia** z celem i datą egzaminu (na poziomie przedmiotu i działu).
- **Import materiału**: wklejanie notatek oraz zdjęcia stron z OCR przez model vision.
- **Ekstrakcja atomowych pojęć** przez Structured Outputs: `title`, `definition`, `mechanism`, `example`, `common_pitfall`.
- **Przegląd i edycja szkiców** przed zatwierdzeniem; ręczne dodawanie pojęć.
- **Tryb 1 — fiszki z samooceną 1–4** (bez wywołań AI, natychmiastowe).
- **Tryb 2 — pytania otwarte** „dlaczego / porównaj” generowane do konkretnego pojęcia.
- **Tryb 3 — technika Feynmana**: wyjaśnienie od zera, ocena kompletności i spójności.
- **Ustrukturyzowany feedback**: `score`, `status`, `what_was_right`, `missing_or_wrong`, `step_by_step_explanation`, `follow_up_question`.
- **SM-2**: `ease_factor`, `interval`, `repetitions`, `lapses`, `next_review_date`, `mastery_level` (`nowe`, `chwiejne`, `opanowane`, `pilne`).
- **Priorytety egzaminacyjne**: w oknie 14 dni słabe pojęcia dostają większy bonus niż opanowane; zaległości również podbijają priorytet.
- **Sesja inteligentna**: dobiera tryb do poziomu opanowania (pilne → Feynman, opanowane → pytanie otwarte, nowe → fiszka).
- **Pulpit / mapa słabych punktów**: rozkład opanowania, terminy, pojęcia wymagające uwagi, ostatnia aktywność, streak.
- **Tryb jasny/ciemny**, responsywny interfejs, paski postępu, wyraźne sekcje feedbacku.
- **Tryb demo AI**: bez klucza API aplikacja działa end-to-end (ekstrakcja heurystyczna, pytania z szablonu, ocena pokrycia pojęć). OCR jest wtedy wyłączone.
- Przykładowy materiał (biologia, historia) przy pierwszym uruchomieniu.

### Można rozbudować

- Konta i synchronizacja między urządzeniami (Sign in with Freebuff jest już wpięty).
- Wersjonowanie materiałów i cofanie importu.
- Obrazy/LaTeX we wzorach, załączniki do pojęć.
- Tryb „porównaj dwa pojęcia” jako osobny generator.
- Rozszerzenie schedulerа do pełnego FSRS z optymalizacją parametrów per użytkownik.
- Eksport/import paczek pojęć, powiadomienia o powtórkach.
- Testy E2E ścieżek studyjnych i ewaluacja jakości promptów na zbiorze referencyjnym.

---

## Architektura i technologie

```
┌─────────────────────────────────────────────────────────────┐
│  React 19 + TypeScript + Tailwind CSS 4 (Vite)              │
│  Pulpit · Przedmiot · Dział · Sesja nauki · Ustawienia      │
└──────────────────────────┬──────────────────────────────────┘
                           │ /api/* (same-origin, JSON)
┌──────────────────────────▼──────────────────────────────────┐
│  Hono na Cloudflare Workers                                  │
│  auth.ts (Freebuff / dev user) · walidacja · structured JSON │
├──────────────────────────┬──────────────────────────────────┤
│  Scheduler (czysty kod)  │  AI adapter (OpenAI-compatible)  │
│  SM-2 · priorytety       │  json_schema · vision · demo      │
├──────────────────────────┴──────────────────────────────────┤
│  D1 = SQLite: subjects, sections, materials, units,          │
│  review_states, attempts, sessions                           │
└─────────────────────────────────────────────────────────────┘
```

Dlaczego tak:

- **Jeden runtime lokalnie i produkcyjnie** — Vite + plugin Cloudflare uruchamia Worker i lokalne D1/Miniflare bez osobnego serwera Node.
- **SQLite bez ORM-a** — D1 to SQLite. Schemat jest tworzony idempotentnie w `src/worker/db.ts`, co eliminuje potrzebę migracji przy starcie i działa identycznie lokalnie oraz po wdrożeniu. Zapytania są parametryzowane i zawsze ograniczone `owner_sub`.
- **Structured Outputs** — każdy prompt wymusza `response_format: json_schema` (z fallbackiem do `json_object` dla zgodnych endpointów). Odpowiedź jest normalizowana przed zapisem.
- **Demo fallback** — brak klucza nie blokuje rdzenia; interfejs jasno oznacza tryb demo.

### Struktura folderów

```
src/
├── shared/types.ts          # typy współdzielone Worker ↔ React
├── worker/
│   ├── index.ts             # Hono, routing /api, auth wrapper
│   ├── auth.ts              # Freebuff auth + loopback dev user
│   ├── db.ts                # schemat SQLite, mappery, streak
│   ├── scheduler.ts         # SM-2, mastery, priorytety (czyste funkcje)
│   ├── ai.ts                # OpenAI adapter + schematy JSON + demo engine
│   ├── seed.ts              # przykładowy materiał i historia
│   └── routes/
│       ├── subjects.ts      # przedmioty, działy
│       ├── sections.ts      # import, szkice, kolejka, sesje
│       ├── units.ts         # pytania, ocena, harmonogram
│       ├── dashboard.ts     # agregacje pulpitu i mapa słabych punktów
│       ├── ai.ts            # OCR / vision
│       └── account.ts       # profil, reset danych
├── app/
│   ├── pages/               # Dashboard, Subjects, Subject, Section, Study…
│   ├── components/          # ui.tsx, Shell, feedback i wskaźniki
│   └── lib/                 # api.ts, format.ts, theme.ts
├── tests/                   # testy schedulerа i auth
└── styles.css               # tokeny jasne/ciemne
```

---

## Uruchomienie krok po kroku

Wymagania: **Bun ≥ 1.2** (Node nie jest wymagany). Projekt korzysta z Vite i lokalnego D1 przez `@cloudflare/vite-plugin`.

```bash
# 1. Zależności
bun install

# 2. Konfiguracja środowiska
cp .dev.vars.example .dev.vars
#    Wpisz OPENAI_API_KEY, aby włączyć pełne AI.
#    Bez klucza aplikacja wystartuje w trybie demo.

# 3. Baza danych
#    Nie ma osobnego kroku migracji: schemat tworzy się przy pierwszym żądaniu
#    w lokalnym D1 (Miniflare). Pliki bazy trzyma katalog .wrangler/.

# 4. Start
bun run dev
# → http://localhost:5173
```

Przy pierwszym wejściu na loopback bez skonfigurowanego logowania aplikacja używa lokalnego użytkownika deweloperskiego i wypełnia konto przykładowym materiałem. To działa wyłącznie na `localhost` / `127.0.0.1`.

### Klucz API i model

`.dev.vars` (lub sekrety hostingu) przyjmuje:

```dotenv
OPENAI_API_KEY=...
OPENAI_BASE_URL=https://api.openai.com/v1   # dowolny endpoint OpenAI-compatible
OPENAI_MODEL=gpt-4o-mini
OPENAI_VISION_MODEL=gpt-4o-mini             # musi obsługiwać obrazy
```

- Klucz jest czytany **wyłącznie w Workerze** (`src/worker/ai.ts`) i nigdy nie trafia do przeglądarki.
- Endpoint musi obsługiwać Structured Outputs (`json_schema`). Jeśli zwraca 400 dla tego formatu, adapter automatycznie ponawia z `json_object`.
- Na Freebuff Sites klucz dodaj jako sekret o nazwie `OPENAI_API_KEY` — nie commituj go.
- `.dev.vars` jest ignorowany przez Git; `.env.example` pokazuje pełną listę zmiennych.

### Pozostałe komendy

```bash
bun run typecheck   # TypeScript, strict
bun test tests      # testy schedulerа SM-2 i auth
bun run build       # dist/client + dist/study/index.js (Worker)
```

---

## Algorytm powtórek i priorytety

Implementacja: `src/worker/scheduler.ts` (czyste funkcje, bez I/O, testowane).

1. Samoocena 1–4 → jakość SM-2: `1 → 1`, `2 → 3`, `3 → 4`, `4 → 5`.
2. Ocena AI 0–100 → jakość `round(score / 20)`.
3. SM-2:
   - jakość < 3: `repetitions = 0`, `interval = 1 dzień`, `lapses += 1`, `ease -= 0.2`;
   - jakość ≥ 3: `repetitions += 1`; interwał `1 → 3 → round(interval × ease)`, maks. 180 dni;
   - `ease` aktualizowane formułą SM-2, ograniczone do `[1.3, 3.0]`.
4. `mastery_level`:
   - `urgent` — jakość ≤ 1 (błąd),
   - `shaky` — jakość 2–3 lub za mało udanych powtórek,
   - `solid` — jakość ≥ 4, co najmniej 2 udane powtórki i interwał ≥ 3 dni.
5. Priorytet (deterministyczny): baza wg opanowania (`urgent 100`, `shaky 82`, `new 62`, `solid 28`) + zaległość (do +30) + bonus egzaminacyjny w oknie 14 dni, silniejszy dla słabych pojęć.
6. „Sesja inteligentna” wybiera tryb: `urgent → Feynman`, `solid → otwarte/fiszka`, `shaky → fiszka z domieszką pytań`, `new → fiszka`.

---

## Model danych (SQLite / D1)

| Tabela | Przeznaczenie |
| --- | --- |
| `subjects` | przedmioty, kolor, cel i data egzaminu |
| `sections` | działy w ramach przedmiotu, opcjonalny własny termin |
| `materials` | zaimportowany tekst źródłowy i jego pochodzenie |
| `units` | atomowe pojęcia + status `draft` / `approved` |
| `review_states` | stan SM-2: ease, interwał, serie, pomyłki, mastery, następna powtórka |
| `attempts` | każda próba: tryb, pytanie, odpowiedź, ocena, feedback JSON |
| `study_sessions` | zakończone sesje (streak i historia) |
| `users` | znacznik pierwszego uruchomienia / seed |

Wszystkie zapytania są filtrowane po `owner_sub`, a mutacje wymagają żądania same-origin. Odpowiedzi spersonalizowane mają `Cache-Control: private, no-store`.

---

## Główne endpointy

| Metoda i ścieżka | Działanie |
| --- | --- |
| `GET /api/me` | profil, streak, tryb AI, capability |
| `GET /api/dashboard` | agregacje pulpitu, słabe punkty, terminy, aktywność |
| `GET/POST /api/subjects` | lista i tworzenie przedmiotów |
| `GET/PATCH/DELETE /api/subjects/:id` | szczegóły i edycja przedmiotu |
| `POST /api/subjects/:id/sections` | nowy dział |
| `GET /api/sections/:id` | dział, pojęcia, materiały, ostatnie próby |
| `POST /api/sections/:id/import` | materiał → szkice pojęć (AI) |
| `POST /api/sections/:id/approve` | zatwierdzenie szkiców |
| `GET /api/sections/:id/queue?mode=smart` | priorytetowa kolejka sesji |
| `POST /api/sections/:id/sessions` | zapis ukończonej sesji |
| `POST /api/units/:id/question` | pytanie otwarte / Feynman (AI) |
| `POST /api/units/:id/attempt` | ocena odpowiedzi + aktualizacja SM-2 |
| `POST /api/units/:id/review` | samoocena fiszki + aktualizacja SM-2 |
| `POST /api/ai/vision` | OCR zdjęcia (vision, bez zapisu pliku) |

---

## Prompty AI — zasady

- System prompt wymusza polski, zwięzłość i **zakaz wymyślania faktów spoza materiału**.
- Ekstrakcja: 3–12 samodzielnych pojęć, każde z pięcioma polami.
- Pytania: zakaz zdradzania odpowiedzi w treści; `expected_points` 3–5 punktów.
- Ocena: wynik odzwierciedla zrozumienie, nie długość; feedback ma wskazać **konkretną** lukę i 2–5 kroków naprawy oraz jedno pytanie kontrolne.
- Każda odpowiedź jest walidowana i normalizowana (`score` 0–100, dozwolone statusy, limity długości, lista kroków).

---

## Git i GitHub

Repozytorium jest zainicjalizowane lokalnie, a historia podzielona na etapy (Conventional Commits). Ten host nie ma zainstalowanego `gh` ani skonfigurowanej autoryzacji GitHuba, więc **wypchnięcie na GitHub wymaga od Ciebie danych repozytorium**:

```bash
# po utworzeniu pustego repozytorium na GitHubie:
git remote add origin git@github.com:TWOJ_LOGIN/lumen.git
git push -u origin main
```

Nie commituj `.dev.vars` ani kluczy API.

---

## Wdrożenie (opcjonalnie)

Projekt jest przygotowany pod Freebuff Sites (`deploy.json`, binding D1 `DB`, opcjonalny R2 `FILES`). Po `bun run build` wdróż przez `sites_deploy` lub standardowy Wrangler. Ustaw `OPENAI_API_KEY` jako sekret środowiska. Dla realnych kont włącz Sign in with Freebuff i skonfiguruj `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER`, `APP_ORIGIN`.

Bez skonfigurowanego auth aplikacja nie wpuści anonimowego użytkownika poza loopbackiem — to celowe.
