'use client'

import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Option<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
  disabled?: boolean
}

export function OptionGroup<T extends string>({ label, value, options, onChange, disabled }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 text-start text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none',
              selected
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-border-strong bg-surface text-muted-foreground hover:text-foreground',
            )}
          >
            <span dir="auto">{option.label}</span>
            {selected ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
          </button>
        )
      })}
    </div>
  )
}
