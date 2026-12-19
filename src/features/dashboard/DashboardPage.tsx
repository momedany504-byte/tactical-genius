import { Link } from 'react-router-dom'
import { getButtonClassName } from '@/components/ui/buttonStyles'
import { Card } from '@/components/ui/Card'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { FormatSpecExplorer } from '@/features/formats/FormatSpecExplorer'
import { DashboardHero } from './DashboardHero'
import { SessionLibraryCard } from './SessionLibraryCard'
import { useLanguage } from '@/services/localization'

export function DashboardPage() {
  const { t } = useLanguage()
  useDocumentTitle()

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <DashboardHero />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,0.9fr)] xl:items-start">
          <section
            id="formats"
            aria-labelledby="formats-heading"
            className="tg-rise tg-rise-2 scroll-mt-24"
          >
            <Card className="p-5 sm:p-6">
              <SectionHeader
                id="formats-heading"
                eyebrow="Pitch reference"
                title="Choose your match format"
                description="Review pitch dimensions and markings before building your session."
              />
              <FormatSpecExplorer idPrefix="dashboard-format-tabs" className="mt-5" />
            </Card>
          </section>

          <div className="grid gap-5">
            <SessionLibraryCard />
            <section aria-label="Coach actions" className="grid gap-3 sm:grid-cols-2">
              <Link to="/studio" className={getButtonClassName({ variant: 'primary' })}>{t('Create a tactical plan')}</Link>
              <Link to="/squads" className={getButtonClassName({ variant: 'secondary' })}>{t('Add a squad')}</Link>
              <Link to="/simulator" className={getButtonClassName({ variant: 'secondary' })}>{t('Open a saved simulation')}</Link>
              <Link to="/workspace" className={getButtonClassName({ variant: 'ghost' })}>{t('Account and workspace')}</Link>
            </section>
          </div>
        </div>

      </div>
    </div>
  )
}
