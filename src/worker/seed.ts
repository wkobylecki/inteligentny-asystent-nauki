import { DAY } from './scheduler'
import { hueFor, id } from './db'

// A worked example, not a demo mode: real concepts, real schedule states and a
// little history so the dashboard and weak-spot map are meaningful on day one.

type SeedUnit = {
  title: string
  definition: string
  mechanism: string
  example: string
  pitfall: string
  mastery?: 'new' | 'shaky' | 'solid' | 'urgent'
  intervalDays?: number
  dueInDays?: number
  repetitions?: number
  lapses?: number
  accuracy?: number
}

const biology: SeedUnit[] = [
  {
    title: 'Dyfuzja prosta',
    definition: 'Ruch cząsteczek z obszaru o wyższym stężeniu do obszaru o niższym stężeniu, bez udziału energii metabolicznej i bez białek transportowych.',
    mechanism: 'Ruch termiczny cząsteczek prowadzi do wyrównywania stężeń, ponieważ przypadkowe przemieszczenia częściej przenoszą cząsteczki z obszaru gęstszego do rzadszego. Napędza ją gradient stężenia, a nie ATP.',
    example: 'Tlen z pęcherzyków płucnych przenika przez błonę do krwi, gdzie jego stężenie jest niższe.',
    pitfall: 'Mylenie dyfuzji z transportem aktywnym: dyfuzja nie wymaga ATP i nie działa wbrew gradientowi.',
    mastery: 'solid',
    intervalDays: 9,
    dueInDays: 4,
    repetitions: 4,
    accuracy: 88,
  },
  {
    title: 'Osmoza',
    definition: 'Przepływ wody przez błonę półprzepuszczalną z roztworu o mniejszym stężeniu substancji rozpuszczonej do roztworu o większym stężeniu.',
    mechanism: 'Woda dąży do wyrównania potencjału wody. Im wyższe stężenie soli, tym niższy potencjał wody, więc woda przemieszcza się w stronę roztworu hipertonicznego, co może prowadzić do skurczu komórki.',
    example: 'Komórka roślinna w roztworze hipotonicznym pobiera wodę, turgor rośnie, a błona naciska na ścianę komórkową.',
    pitfall: 'Osmoza to nie dyfuzja substancji rozpuszczonej — przez błonę przechodzi woda, nie sól.',
    mastery: 'shaky',
    intervalDays: 3,
    dueInDays: -1,
    repetitions: 2,
    lapses: 1,
    accuracy: 55,
  },
  {
    title: 'Transport aktywny',
    definition: 'Przemieszczanie substancji wbrew gradientowi stężenia z udziałem białek nośnikowych i energii z ATP.',
    mechanism: 'Białko nośnikowe zmienia konformację po związaniu cząsteczki i hydrolizie ATP, przenosząc ją na drugą stronę błony. Energia ATP jest potrzebna, ponieważ ruch odbywa się przeciw gradientowi.',
    example: 'Pompa sodowo-potasowa wypompowuje trzy jony Na⁺ na zewnątrz i wciąga dwa jony K⁺ do wnętrza komórki.',
    pitfall: 'Mylenie transportu aktywnego z ułatwioną dyfuzją — ta druga korzysta z białek, ale nie z ATP i nie działa wbrew gradientowi.',
    mastery: 'urgent',
    intervalDays: 1,
    dueInDays: -2,
    repetitions: 0,
    lapses: 3,
    accuracy: 30,
  },
  {
    title: 'Gradient elektrochemiczny',
    definition: 'Suma różnicy stężeń i różnicy ładunków elektrycznych po obu stronach błony, wyznaczająca kierunek ruchu jonów.',
    mechanism: 'Jony są przyciągane przez ładunek przeciwny i wypychane przez stężenie. Obie siły mogą działać zgodnie lub przeciwnie, dlatego sam gradient stężeń nie wystarcza do przewidzenia kierunku przepływu.',
    example: 'W spoczynkowym potencjale błony jony K⁺ są wypychane na zewnątrz przez gradient stężenia, ale zatrzymywane przez ujemny ładunek wnętrza.',
    pitfall: 'Pomijanie składnika elektrycznego: sam gradient stężeń nie opisuje ruchu jonów.',
    mastery: 'shaky',
    intervalDays: 2,
    dueInDays: 0,
    repetitions: 1,
    accuracy: 60,
  },
  {
    title: 'Pompa sodowo-potasowa',
    definition: 'Białko błonowe utrzymujące wysokie stężenie K⁺ wewnątrz komórki i Na⁺ na zewnątrz, zużywające ATP.',
    mechanism: 'Trzy jony Na⁺ wiążą się od wnętrza i są wypompowywane po hydrolizie ATP; jednocześnie dwa jony K⁺ są wciągane do środka. Cykl utrzymuje różnicę ładunków, która podtrzymuje potencjał spoczynkowy.',
    example: 'W neuronie pompa pracuje stale, przywracając stężenia jonów po przejściu potencjału czynnościowego.',
    pitfall: 'Błędne twierdzenie, że pompa przepuszcza jony w obu kierunkach jednocześnie — cykl jest uporządkowany i stechiometryczny.',
    mastery: 'new',
    dueInDays: 0,
  },
  {
    title: 'Potencjał spoczynkowy',
    definition: 'Różnica potencjałów między wnętrzem a zewnętrzem komórki nerwowej w stanie spoczynku, zwykle około −70 mV.',
    mechanism: 'Niska przepuszczalność błony dla Na⁺ i wyższa dla K⁺ sprawiają, że K⁺ dyfunduje na zewnątrz, pozostawiając wewnątrz nadmiar ujemnych ładunków. Pompa sodowo-potasowa utrzymuje ten stan.',
    example: 'Niepobudzony neuron ma wnętrze ujemne względem otoczenia; bodziec progowy uruchamia depolaryzację.',
    pitfall: 'Mylenie potencjału spoczynkowego z potencjałem czynnościowym: spoczynkowy jest stanem stabilnym, nie impulsem.',
    mastery: 'solid',
    intervalDays: 12,
    dueInDays: 7,
    repetitions: 5,
    accuracy: 90,
  },
  {
    title: 'Sprzężenie zwrotne ujemne',
    definition: 'Mechanizm regulacji, w którym skutek hamuje własną przyczynę, przywracając wartość do punktu równowagi.',
    mechanism: 'Czujnik wykrywa odchylenie od wartości docelowej, regulator uruchamia reakcję korygującą, a efekt tej reakcji zmniejsza odchylenie. Pętla wygasa, gdy parametr wraca do normy.',
    example: 'Wzrost stężenia glukozy pobudza wydzielanie insuliny, która obniża glukozę, a spadek stężenia zmniejsza wydzielanie insuliny.',
    pitfall: 'Mylenie z dodatnim sprzężeniem zwrotnym, które wzmacnia odchylenie (np. krzepnięcie krwi) zamiast je korygować.',
    mastery: 'new',
    dueInDays: 0,
  },
  {
    title: 'Turgor komórkowy',
    definition: 'Ciśnienie wewnętrzne wywierane przez wodę na ścianę komórkową rośliny, utrzymujące jej kształt i sztywność.',
    mechanism: 'Woda napływa do wakuoli przez osmozę, zwiększa objętość protoplastu, a ściana komórkowa przeciwstawia się rozciąganiu. Równowaga ciśnień zatrzymuje dalszy napływ wody.',
    example: 'Zwiędnięta roślina po podlaniu odzyskuje sztywność, gdy komórki wchłoną wodę i turgor wzrośnie.',
    pitfall: 'Turgor nie jest tym samym co ciśnienie osmotyczne — turgor to ciśnienie na ścianę, a ciśnienie osmotyczne to siła napędzająca wodę.',
    mastery: 'shaky',
    intervalDays: 3,
    dueInDays: 1,
    repetitions: 2,
    accuracy: 72,
  },
]

const history: SeedUnit[] = [
  {
    title: 'Przyczyny rewolucji przemysłowej',
    definition: 'Zbieg dostępności węgla i żelaza, kapitału z handlu kolonialnego, taniej siły roboczej i innowacji technicznych w XVIII-wiecznej Anglii.',
    mechanism: 'Węgiel zapewnił tanią energię, maszyna parowa zamieniła ją w pracę, a fabryki skupiły produkcję. Wzrost produktywności obniżył ceny, co zwiększyło popyt i dalej napędzało inwestycje.',
    example: 'Przędzalnie w Manchesterze: maszyny parowe napędzały krosna, a produkcja tkanin wzrosła wielokrotnie.',
    pitfall: 'Sprowadzanie przyczyny do jednego wynalazku — rewolucja była efektem współdziałania energii, kapitału, pracy i instytucji.',
    mastery: 'shaky',
    intervalDays: 4,
    dueInDays: -1,
    repetitions: 2,
    accuracy: 66,
  },
  {
    title: 'Urbanizacja XIX wieku',
    definition: 'Szybki wzrost miast związany z migracją ludności wiejskiej do ośrodków przemysłowych.',
    mechanism: 'Fabryki tworzyły miejsca pracy, więc ludzie przenosili się bliżej nich. Gęstość zaludnienia rosła szybciej niż infrastruktura, co prowadziło do problemów sanitarnych i budownictwa czynszowego.',
    example: 'Londyn powiększył się z około miliona mieszkańców w 1800 roku do ponad sześciu milionów w 1900.',
    pitfall: 'Traktowanie urbanizacji wyłącznie jako wzrostu liczby ludności miast, bez uwzględnienia zmian struktury społecznej i warunków życia.',
    mastery: 'new',
    dueInDays: 0,
  },
  {
    title: 'Kapitalizm przemysłowy',
    definition: 'System, w którym środki produkcji są własnością prywatną, a produkcja nastawiona jest na rynek i zysk.',
    mechanism: 'Właściciele inwestują kapitał, zatrudniają pracę najemną i sprzedają towary. Zysk jest reinwestowany, co napędza akumulację kapitału i wzrost skali produkcji.',
    example: 'Rodziny fabrykanckie w Anglii inwestowały zyski z tekstyliów w kolej i hutnictwo.',
    pitfall: 'Utożsamianie kapitalizmu przemysłowego z merkantylizmem — ten drugi opierał się na handlu i regulacjach państwowych, nie na produkcji fabrycznej.',
    mastery: 'solid',
    intervalDays: 14,
    dueInDays: 10,
    repetitions: 4,
    accuracy: 85,
  },
]

const seedSections = [
  {
    subject: 'Biologia',
    subjectDescription: 'Błona komórkowa, transport i regulacja. Materiał do sprawdzianu.',
    examGoal: 'Sprawdzian z cytologii',
    examInDays: 6,
    section: 'Błona i transport',
    sectionGoal: 'Dział 2: transport przez błonę',
    sectionExamInDays: 6,
    units: biology,
  },
  {
    subject: 'Historia',
    subjectDescription: 'Europa w XIX wieku — przemysł, miasta, idee.',
    examGoal: 'Test z epoki industrialnej',
    examInDays: 19,
    section: 'Rewolucja przemysłowa',
    sectionGoal: null,
    sectionExamInDays: null,
    units: history,
  },
]

export async function seedUser(db: D1Database, owner: string) {
  const t = Date.now()
  const statements: D1PreparedStatement[] = []

  for (const group of seedSections) {
    const subjectId = id()
    const sectionId = id()
    const created = t - 21 * DAY
    statements.push(
      db
        .prepare(`INSERT INTO subjects (id, owner_sub, name, description, hue, exam_goal, exam_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(
          subjectId,
          owner,
          group.subject,
          group.subjectDescription,
          hueFor(group.subject),
          group.examGoal,
          group.examInDays === null ? null : t + group.examInDays * DAY,
          created,
          t - 2 * DAY,
        ),
      db
        .prepare(`INSERT INTO sections (id, owner_sub, subject_id, name, description, exam_goal, exam_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(
          sectionId,
          owner,
          subjectId,
          group.section,
          null,
          group.sectionGoal,
          group.sectionExamInDays === null ? null : t + group.sectionExamInDays * DAY,
          created,
          t - 2 * DAY,
        ),
      db
        .prepare(`INSERT INTO materials (id, owner_sub, section_id, title, source_type, content, created_at) VALUES (?, ?, ?, ?, 'text', ?, ?)`)
        .bind(
          id(),
          owner,
          sectionId,
          'Notatki z lekcji',
          group.units.map((u) => `${u.title}: ${u.definition}`).join('\n'),
          created,
        ),
    )

    group.units.forEach((unit, index) => {
      const unitId = id()
      const mastery = unit.mastery ?? 'new'
      const lastReviewed = mastery === 'new' ? null : t - (index + 2) * DAY
      const nextReview = unit.dueInDays === undefined ? null : t + unit.dueInDays * DAY
      statements.push(
        db
          .prepare(
            `INSERT INTO units (id, owner_sub, section_id, title, definition, mechanism, example, common_pitfall, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?)`,
          )
          .bind(unitId, owner, sectionId, unit.title, unit.definition, unit.mechanism, unit.example, unit.pitfall, created + index * 60_000, created + index * 60_000),
        db
          .prepare(
            `INSERT INTO review_states (unit_id, owner_sub, section_id, ease, interval_days, repetitions, lapses, mastery, next_review_at, last_reviewed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            unitId,
            owner,
            sectionId,
            mastery === 'solid' ? 2.6 : mastery === 'urgent' ? 2.1 : 2.4,
            unit.intervalDays ?? 0,
            unit.repetitions ?? (mastery === 'new' ? 0 : 2),
            unit.lapses ?? 0,
            mastery,
            nextReview,
            lastReviewed,
            created,
          ),
      )
      if (unit.accuracy !== undefined) {
        const createdAt = t - (index + 1) * DAY
        const feedback =
          unit.accuracy >= 75
            ? {
                score: unit.accuracy,
                status: 'partial',
                whatWasRight: 'Poprawnie wskazano główny mechanizm i kierunek zależności.',
                missingOrWrong: 'Zabrakło precyzyjnego przykładu i warunku granicznego.',
                stepByStep: ['Zacznij od definicji.', 'Dodaj mechanizm przyczynowo-skutkowy.', 'Zakończ konkretnym przykładem.'],
                followUpQuestion: 'Jak zmieniłby się wynik, gdyby zabrakło kluczowego warunku?',
              }
            : {
                score: unit.accuracy,
                status: 'incorrect',
                whatWasRight: 'Widać próbę opisania zjawiska własnymi słowami.',
                missingOrWrong: 'Pominięto ogniwo przyczynowe i pomylono pojęcia pokrewne.',
                stepByStep: ['Nazwij zjawisko precyzyjnie.', 'Wskaż, co jest przyczyną, a co skutkiem.', 'Sprawdź, czy nie mylisz go z sąsiednim pojęciem.'],
                followUpQuestion: 'Czym ten proces różni się od najbardziej podobnego pojęcia z działu?',
              }
        statements.push(
          db
            .prepare(
              `INSERT INTO attempts (id, owner_sub, section_id, unit_id, mode, question, answer, rating, score, status, feedback, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
            )
            .bind(
              id(),
              owner,
              sectionId,
              unitId,
              index % 2 === 0 ? 'open' : 'feynman',
              `Dlaczego „${unit.title}” działa w ten sposób?`,
              'Odpowiedź próbna z historii nauki.',
              unit.accuracy,
              feedback.status,
              JSON.stringify(feedback),
              (80 + index * 13) * 1000,
              createdAt,
            ),
        )
      }
    })

    for (const daysAgo of [0, 1, 2, 4, 5, 8, 9, 12]) {
      statements.push(
        db
          .prepare(`INSERT INTO study_sessions (id, owner_sub, section_id, mode, items, score_sum, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, sectionId, daysAgo % 2 === 0 ? 'smart' : 'flashcard', 10, 720, 9 * 60_000, t - daysAgo * DAY - 3 * 3_600_000),
      )
    }
  }

  statements.push(
    db.prepare(`INSERT INTO seeds (owner_sub, version, seeded_at) VALUES (?, 1, ?) ON CONFLICT(owner_sub) DO UPDATE SET version = excluded.version, seeded_at = excluded.seeded_at`).bind(owner, t),
  )
  statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
}

export async function clearUser(db: D1Database, owner: string) {
  await db.batch(
    ['attempts', 'study_sessions', 'review_states', 'units', 'materials', 'sections', 'subjects', 'seeds'].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner),
    ),
  )
  await db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner).run()
}
