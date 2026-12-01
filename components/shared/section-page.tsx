import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/ui/headers'
import type { SectionDef } from '@/config/sections'
import type { MessageKey } from '@/i18n/config'
import { getServerTranslator } from '@/lib/preferences/server'

interface Props {
  section: SectionDef
  parentHref: string
  parentLabelKey: MessageKey
  children: ReactNode
}

/** Route shell for a section that always renders its implemented feature. */
export async function SectionPage({ section, parentHref, parentLabelKey, children }: Props) {
  const { t } = await getServerTranslator()

  return (
    <div className="mx-auto max-w-3xl">
      <nav aria-label={t('nav.back')} className="pb-3">
        <Link
          href={parentHref}
          className="inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className="size-4 rotate-180 rtl:rotate-0" aria-hidden="true" />
          {t(parentLabelKey)}
        </Link>
      </nav>
      <PageHeader title={t(section.titleKey)} description={t(section.descriptionKey)} />
      {children}
    </div>
  )
}
