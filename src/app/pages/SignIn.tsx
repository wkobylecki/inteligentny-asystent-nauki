import { motion } from 'motion/react'
import { ArrowRight, Database, Sparkles } from 'lucide-react'

import { Logo } from '../components/Shell'

export function SignIn() {
  const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`)
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center px-5 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto grid w-full max-w-[1120px] flex-1 items-center gap-12 px-5 pb-16 sm:px-8 lg:grid-cols-2">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="max-w-md">
          <p className="inline-flex items-center gap-1.5 rounded-control bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent">
            <Sparkles className="size-3.5" /> Aktywne uczenie, nie kolejny czat
          </p>
          <h1 className="mt-4 text-balance text-[40px] font-bold leading-[1.04] tracking-[-0.03em] sm:text-[50px]">Zrozum materiał, zanim zabraknie czasu</h1>
          <p className="mt-4 text-[15.5px] leading-relaxed text-muted">
            Wgraj notatki. System rozbije je na atomowe pojęcia, będzie sprawdzał rozumienie pytaniami otwartymi i zaplanuje powtórki pod datę Twojego sprawdzianu.
          </p>
          <a
            href={`/auth/freebuff/signin?returnTo=${returnTo}`}
            className="mt-8 inline-flex h-12 items-center gap-2 rounded-control bg-fg px-5 text-[14.5px] font-medium text-white transition-colors hover:opacity-90"
          >
            <span className="grid size-5 place-items-center rounded-[6px] bg-white text-[11px] font-bold text-fg">F</span>
            Zaloguj się przez Freebuff
            <ArrowRight className="size-4" />
          </a>
          <p className="mt-4 text-[12.5px] text-faint">Bez hasła. Twoje przedmioty i postęp są przypisane do konta.</p>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 24, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: -1.5 }} transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }} className="relative mx-auto hidden w-full max-w-[440px] lg:block">
          <div className="absolute inset-0 translate-x-4 translate-y-4 rotate-3 rounded-[28px] bg-accent-soft" />
          <div className="absolute inset-0 translate-x-2 translate-y-2 rotate-1 rounded-[28px] bg-surface shadow-card" />
          <div className="relative rounded-[28px] bg-surface p-7 shadow-float">
            <p className="text-[11.5px] font-medium uppercase tracking-wider text-faint">Pytanie otwarte · Biologia</p>
            <p className="mt-2 text-[20px] font-semibold leading-snug">Dlaczego pompa sodowo-potasowa musi zużywać ATP?</p>
            <div className="mt-4 rounded-control bg-surface-2 p-3 text-[12.5px] leading-relaxed text-muted">Bo przesuwa jony wbrew gradientowi…</div>
            <div className="mt-4 flex items-center justify-between rounded-control bg-success-soft px-3 py-2 text-[12px] font-medium text-success">
              <span>Co było poprawne</span>
              <span>78%</span>
            </div>
            <div className="mt-2 rounded-control bg-danger-soft px-3 py-2 text-[12px] font-medium text-danger">Luka: stechiometria 3 Na⁺ / 2 K⁺</div>
          </div>
        </motion.div>
      </main>
    </div>
  )
}

export function SetupNeeded({ message }: { message: string }) {
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-card bg-surface-2 text-muted">
          <Database className="size-5" />
        </div>
        <h1 className="mt-4 text-[20px] font-semibold tracking-tight">Prawie gotowe</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{message}</p>
        <p className="mt-4 text-[13px] text-faint">Dodaj magazyn D1 o nazwie DB i wdróż aplikację ponownie.</p>
      </div>
    </div>
  )
}
