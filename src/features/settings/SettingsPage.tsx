import { BadgeCheck } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useLanguage } from '@/services/localization'
import { BrandKitCard } from './BrandKitCard'

/**
 * Local-first Club Identity. Everything here works for guests with no account or
 * email; the Club Brand Kit is the single foundation card for Batch 1.
 */
export function SettingsPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('Club Identity'))
  return (
    <div className="mx-auto w-full max-w-[960px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow={t('Workspace')}
          title={t('Club Identity')}
          icon={BadgeCheck}
          description={t('Your club identity and local workspace preferences. No account is needed.')}
        />
        <BrandKitCard />
      </div>
    </div>
  )
}
