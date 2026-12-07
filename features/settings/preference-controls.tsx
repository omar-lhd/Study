'use client'

import { Check, Moon, Sun } from 'lucide-react'
import { usePreferences } from '@/components/providers/preferences-provider'
import { Card } from '@/components/ui/card'
import { OptionGroup } from '@/components/ui/option-group'
import { LOCALES, type Locale } from '@/i18n/config'
import { THEMES, type Theme } from '@/lib/preferences/config'

export function LanguageSettings() {
  const { locale, setLocale, pending, t } = usePreferences()

  return (
    <Card className="space-y-4">
      <OptionGroup<Locale>
        label={t('settings.language')}
        value={locale}
        onChange={setLocale}
        disabled={pending}
        options={LOCALES.map((value) => ({ value, label: t(`lang.${value}`) }))}
      />
      <p className="text-sm text-muted-foreground">{t('settings.language.persisted')}</p>
    </Card>
  )
}

export function AppearanceSettings() {
  const { theme, setTheme, t, pending } = usePreferences()

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-semibold">{t('settings.appearance')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.appearance.persisted')}</p>
      </div>
      <div role="radiogroup" aria-label={t('settings.appearance')} className="grid gap-3 sm:grid-cols-2">
        {THEMES.map((value) => {
          const selected = theme === value
          const dark = value === 'dark'
          const Icon = dark ? Moon : Sun
          const previewBackground = dark ? '#111629' : '#F4F3FC'
          const previewCard = dark ? '#1C2540' : '#FFFFFF'
          const previewBorder = dark ? '#34405F' : '#DEDEEF'
          const previewText = dark ? '#F4F3FC' : '#202344'
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={pending}
              onClick={() => setTheme(value as Theme)}
              className={`group rounded-2xl border p-3 text-start transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${selected ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-border hover:border-primary/40 hover:bg-secondary/40'}`}
            >
              <span
                aria-hidden="true"
                className="block overflow-hidden rounded-xl border p-2.5"
                style={{ backgroundColor: previewBackground, borderColor: previewBorder }}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: previewText, opacity: 0.82 }} />
                  <span className="flex gap-1">
                    <span className="size-2 rounded-full" style={{ backgroundColor: '#7867F7' }} />
                    <span className="size-2 rounded-full" style={{ backgroundColor: '#36C9C6' }} />
                  </span>
                </span>
                <span className="mt-3 grid grid-cols-[1fr_2fr] gap-1.5">
                  <span className="h-10 rounded-lg border" style={{ backgroundColor: previewCard, borderColor: previewBorder }} />
                  <span className="space-y-1.5 rounded-lg border p-1.5" style={{ backgroundColor: previewCard, borderColor: previewBorder }}>
                    <span className="block h-1.5 w-2/3 rounded-full" style={{ backgroundColor: previewText, opacity: 0.75 }} />
                    <span className="block h-1.5 w-full rounded-full" style={{ backgroundColor: previewText, opacity: 0.2 }} />
                    <span className="block h-1.5 w-1/2 rounded-full" style={{ backgroundColor: '#7867F7' }} />
                  </span>
                </span>
              </span>
              <span className="mt-3 flex items-center gap-2">
                <Icon className={`size-4 ${selected ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden="true" />
                <span className="flex-1 text-sm font-semibold">{t(`theme.${value}`)}</span>
                {selected ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
              </span>
            </button>
          )
        })}
      </div>
    </Card>
  )
}
