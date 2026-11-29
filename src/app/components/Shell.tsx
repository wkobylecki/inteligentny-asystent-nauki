import { Flame, LayoutDashboard, Moon, Sun } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router'

import { BRAND } from '../../shared/types'
import { useMe } from '../lib/api'
import { cx } from '../lib/cx'
import { useTheme } from '../lib/theme'
import { Avatar } from './ui'

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cx('inline-flex items-center gap-2.5 text-[16px] font-semibold tracking-tight', className)}>
      <span className="relative grid size-8 place-items-center rounded-[11px] bg-accent">
        <span className="absolute size-[17px] rounded-full border-2 border-white/85" />
        <span className="absolute size-[7px] rounded-full bg-white" />
      </span>
      {BRAND}
    </Link>
  )
}

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme()
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Włącz tryb jasny' : 'Włącz tryb ciemny'}
      className={cx('grid size-9 place-items-center rounded-control text-muted transition-colors hover:bg-surface-2 hover:text-fg', className)}
    >
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  )
}

const linkClass = 'inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-[13.5px] font-medium transition-colors'

export function Shell() {
  const { data: me } = useMe()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-7">
            <Logo />
            <nav className="hidden items-center gap-0.5 sm:flex">
              <NavLink to="/" end className={({ isActive }) => cx(linkClass, isActive ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
                <LayoutDashboard className="size-4" />
                Pulpit
              </NavLink>
              <NavLink to="/subjects" className={({ isActive }) => cx(linkClass, isActive ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
                Przedmioty
              </NavLink>
            </nav>
          </div>
          <div className="flex items-center gap-1">
            {me && me.streak > 0 && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-control bg-warning-soft px-2.5 text-[12.5px] font-semibold text-warning" title="Dni nauki z rzędu">
                <Flame className="size-3.5" />
                {me.streak}
              </span>
            )}
            <ThemeToggle />
            <NavLink to="/settings" className="ml-1 grid size-9 place-items-center rounded-full" aria-label="Ustawienia">
              {me && <Avatar name={me.user.name ?? me.user.email ?? 'Ty'} hue={255} src={me.user.picture} size={32} />}
            </NavLink>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1120px] px-5 py-8 pb-24 sm:px-8 sm:py-10 sm:pb-10">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 border-t border-line bg-bg/95 p-2 backdrop-blur-xl sm:hidden">
        <NavLink to="/" end className={({ isActive }) => cx('flex h-11 items-center justify-center gap-2 rounded-control text-[13.5px] font-medium', isActive ? 'bg-surface shadow-card' : 'text-muted')}>
          <LayoutDashboard className="size-4" /> Pulpit
        </NavLink>
        <NavLink to="/subjects" className={({ isActive }) => cx('flex h-11 items-center justify-center gap-2 rounded-control text-[13.5px] font-medium', isActive ? 'bg-surface shadow-card' : 'text-muted')}>
          Przedmioty
        </NavLink>
      </nav>
    </div>
  )
}

/** Full-screen frame for a study session: a slim header with a way out. */
export function StudyFrame({ title, subtitle, progress, onExit, children, right }: { title: string; subtitle?: string; progress?: number; onExit: () => void; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 bg-bg/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[900px] items-center gap-3 px-5 sm:px-8">
          <button type="button" onClick={onExit} className="inline-flex h-9 items-center rounded-control px-3 text-[13.5px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg">
            Zakończ
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-[13.5px] font-medium">{title}</p>
            {subtitle && <p className="truncate text-[11.5px] text-faint">{subtitle}</p>}
          </div>
          <div className="flex min-w-[64px] justify-end">{right ?? <ThemeToggle />}</div>
        </div>
        {progress !== undefined && (
          <div className="mx-auto max-w-[900px] px-5 sm:px-8">
            <div className="h-1 overflow-hidden rounded-full bg-raised">
              <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-[900px] flex-1 flex-col px-5 py-7 sm:px-8 sm:py-9">{children}</main>
    </div>
  )
}
