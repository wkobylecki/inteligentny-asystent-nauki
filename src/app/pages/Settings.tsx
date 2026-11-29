import { useState } from 'react'

import { AiBadge } from '../components/bits'
import { Avatar, Badge, Button, Card, ConfirmDialog, useToast } from '../components/ui'
import { api, useApiMutation, useMe } from '../lib/api'
import { useTheme } from '../lib/theme'

export function Settings() {
  const { data: me } = useMe()
  const toast = useToast()
  const { theme, toggle } = useTheme()
  const [confirm, setConfirm] = useState<'reset' | 'clear' | null>(null)
  const keys = ['me', 'dashboard', 'subjects', 'subject', 'section']
  const reset = useApiMutation(() => api('/account/reset', { method: 'POST' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      toast('Przykładowy materiał przywrócony')
    },
  })
  const clear = useApiMutation(() => api('/account/data', { method: 'DELETE' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      toast('Dane wyczyszczone')
    },
  })
  if (!me) return null

  return (
    <div className="mx-auto max-w-[680px]">
      <h1 className="text-[25px] font-semibold tracking-[-0.02em]">Ustawienia</h1>

      <section className="mt-7">
        <h2 className="text-[13px] font-semibold text-muted">Konto</h2>
        <Card className="mt-2 flex items-center gap-4 p-4">
          <Avatar name={me.user.name ?? me.user.email ?? 'Ty'} hue={255} src={me.user.picture} size={46} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-medium">{me.user.name ?? 'Zalogowany użytkownik'}</p>
            {me.user.email && <p className="truncate text-[12.5px] text-muted">{me.user.email}</p>}
          </div>
          {me.capabilities.auth === 'freebuff' ? (
            <form method="post" action="/auth/freebuff/signout">
              <input type="hidden" name="returnTo" value="/" />
              <Button type="submit">Wyloguj</Button>
            </form>
          ) : (
            <Badge tone="warning">Użytkownik lokalny</Badge>
          )}
        </Card>
      </section>

      <section className="mt-7">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold text-muted">Silnik AI</h2>
          <AiBadge mode={me.capabilities.ai.mode} />
        </div>
        <Card className="mt-2 p-4">
          {me.capabilities.ai.mode === 'live' ? (
            <>
              <p className="text-[13.5px] font-medium">Structured Outputs aktywne</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                Model <span className="font-mono text-[11.5px]">{me.capabilities.ai.model}</span> generuje pojęcia, pytania i oceny w wymuszonym formacie JSON. Klucz pozostaje po stronie serwera i nigdy nie trafia do przeglądarki.
              </p>
            </>
          ) : (
            <>
              <p className="text-[13.5px] font-medium">Tryb demo — działanie bez klucza</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                Rdzeń działa w pełni: ekstrakcja pojęć, harmonogram, fiszki i ocena odpowiedzi. Demo dzieli notatki mechanicznie i ocenia pokrycie pojęć, więc przed nauką zatwierdź i popraw pojęcia. Aby włączyć prawdziwe zrozumienie semantyczne oraz OCR, ustaw <span className="font-mono text-[11.5px]">OPENAI_API_KEY</span> w <span className="font-mono text-[11.5px]">.dev.vars</span> (lokalnie) lub w sekrecie hostingu. Zmienne: <span className="font-mono text-[11.5px]">OPENAI_BASE_URL</span>, <span className="font-mono text-[11.5px]">OPENAI_MODEL</span>, <span className="font-mono text-[11.5px]">OPENAI_VISION_MODEL</span>.
              </p>
            </>
          )}
        </Card>
      </section>

      <section className="mt-7">
        <h2 className="text-[13px] font-semibold text-muted">Wygląd</h2>
        <Card className="mt-2 flex items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium">Motyw {theme === 'dark' ? 'ciemny' : 'jasny'}</p>
            <p className="text-[12px] text-muted">Preferencja jest zapisywana w tej przeglądarce.</p>
          </div>
          <Button onClick={toggle}>Przełącz motyw</Button>
        </Card>
      </section>

      <section className="mt-7">
        <h2 className="text-[13px] font-semibold text-muted">Połączenia</h2>
        <Card className="mt-2 divide-y divide-line">
          {[
            ['Baza danych (D1 / SQLite)', me.capabilities.database, 'DB'],
            ['Pliki i obrazy (R2)', me.capabilities.files, 'FILES'],
            ['Sign in with Freebuff', me.capabilities.auth === 'freebuff', 'FREEBUFF_CLIENT_ID'],
            ['Structured Outputs AI', me.capabilities.ai.mode === 'live', 'OPENAI_API_KEY'],
          ].map(([label, ok, detail]) => (
            <div key={label as string} className="flex h-13 items-center gap-3 px-4">
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{label}</span>
                <span className="block truncate text-[11.5px] text-faint">{detail}</span>
              </span>
              <Badge tone={ok ? 'success' : 'neutral'} dot>{ok ? 'Połączone' : 'Nieaktywne'}</Badge>
            </div>
          ))}
        </Card>
      </section>

      <section className="mt-7">
        <h2 className="text-[13px] font-semibold text-muted">Dane</h2>
        <Card className="mt-2 divide-y divide-line">
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Przywróć przykład</span>
              <span className="block text-[12px] text-muted">Zastępuje Twoje przedmioty przykładowym materiałem z biologii i historii.</span>
            </span>
            <Button onClick={() => setConfirm('reset')}>Przywróć</Button>
          </div>
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Wyczyść wszystkie dane</span>
              <span className="block text-[12px] text-muted">Usuwa przedmioty, pojęcia, próby i historię. Nieodwracalne.</span>
            </span>
            <Button variant="danger" onClick={() => setConfirm('clear')}>Wyczyść</Button>
          </div>
        </Card>
      </section>

      <ConfirmDialog open={confirm === 'reset'} onClose={() => setConfirm(null)} onConfirm={() => reset.mutate(undefined)} loading={reset.isPending} title="Przywrócić przykład?" description="Twoje obecne przedmioty i postęp zostaną zastąpione." confirmLabel="Przywróć" />
      <ConfirmDialog open={confirm === 'clear'} onClose={() => setConfirm(null)} onConfirm={() => clear.mutate(undefined)} loading={clear.isPending} title="Wyczyścić wszystkie dane?" description="Wszystkie przedmioty, działy, pojęcia, próby i postęp zostaną usunięte." confirmLabel="Wyczyść wszystko" />
    </div>
  )
}
