import { Link } from 'react-router-dom'
import { ArrowRight, CirclePlay, ClipboardList, FolderOpen, Users, WandSparkles } from 'lucide-react'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { useLanguage } from '@/services/localization'

export function DashboardHero() {
  const { t } = useLanguage()
  return (
    <section
      aria-labelledby="dashboard-hero-heading"
      className="tg-rise relative overflow-hidden rounded-3xl border border-line bg-surface/70"
    >
      <div className="tg-hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="tg-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="relative grid gap-8 p-5 sm:p-8 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] xl:items-center xl:gap-10 xl:p-10">
        <div>
          <h1
            id="dashboard-hero-heading"
            className="mt-5 max-w-[13ch] text-balance text-[2.4rem] font-semibold leading-[1.0] tracking-[-0.042em] text-ink sm:text-5xl xl:text-[3.6rem]"
          >
            {t('Build the plan.')}{' '}
            <span className="bg-[linear-gradient(100deg,#D9F7E7_0%,#7ADFAB_46%,#2FBF7A_100%)] bg-clip-text text-transparent">
              {t('Read the game.')}
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-pretty text-[14px] leading-7 text-ink-muted sm:text-[15px]">
            {t('Prepare your squad, map the key movements, and rehearse the plan before match day.')}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Link to="/studio" className={getButtonClassName({ variant: 'primary', size: 'md' })}>
              {t('Open Tactical Studio')}
              <ArrowRight className="size-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link to="/simulator" className={getButtonClassName({ variant: 'secondary', size: 'md' })}>
              <CirclePlay className="size-4" strokeWidth={2} aria-hidden="true" />
              {t('Run a simulation')}
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-ink-subtle">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-turf-300" aria-hidden="true" />
              {t('Your plans and squad stay close at hand')}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-canvas/70 p-4 backdrop-blur-sm sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-subtle">{t('Start with a coaching task')}</p>
          </div>
          <div className="mt-4 grid gap-2">
            <CoachAction to="/sessions" icon={FolderOpen} title="Resume a session" detail="Pick up where your last plan left off" />
            <CoachAction to="/squads" icon={Users} title="Set up your squad" detail="Add players and build a matchday group" />
            <CoachAction to="/simulator" icon={ClipboardList} title="Review a simulation" detail="Open a saved rehearsal and its results" />
            <CoachAction to="/studio" icon={WandSparkles} title="Create a plan" detail="Set your shape and map key movements" />
          </div>
        </div>
      </div>
    </section>
  )
}

function CoachAction({ to, icon: Icon, title, detail }: { to: string; icon: typeof FolderOpen; title: string; detail: string }) {
  const { t } = useLanguage()
  return <Link to={to} className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-canvas/45 px-3 py-2.5 transition-colors hover:border-turf-400/30 hover:bg-turf-400/[0.04]">
    <Icon className="size-4 shrink-0 text-turf-300" aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold text-ink">{t(title)}</span><span className="block truncate text-[10.5px] text-ink-muted">{t(detail)}</span></span>
    <ArrowRight className="size-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
  </Link>
}
