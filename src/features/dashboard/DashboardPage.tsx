import { Database } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { FormatSpecExplorer } from '@/features/formats/FormatSpecExplorer'
import { DashboardHero } from './DashboardHero'
import { FoundationToolkitCard } from './FoundationToolkitCard'
import { RoadmapSection } from './RoadmapSection'
import { SessionLibraryCard } from './SessionLibraryCard'

export function DashboardPage() {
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
                eyebrow="Platform foundation"
                title="Three formats. Three real layouts."
                description="Official dimensions and markings from the domain layer — the same data the live 3D studio renders."
                actions={
                  <Badge tone="info" icon={Database} size="sm">
                    Official specs
                  </Badge>
                }
              />
              <FormatSpecExplorer idPrefix="dashboard-format-tabs" className="mt-5" />
            </Card>
          </section>

          <div className="grid gap-5">
            <SessionLibraryCard />
            <FoundationToolkitCard />
          </div>
        </div>

        <RoadmapSection />
      </div>
    </div>
  )
}
