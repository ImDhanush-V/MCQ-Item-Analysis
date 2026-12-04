import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useDebouncedValue } from '@/lib/debounce'
import { cn } from '@/lib/utils'

export interface SilkyOption {
  value: string
  label: string
  badge?: string
  meta?: string
}

export const SilkySelect = memo(function SilkySelect({
  id,
  label,
  value,
  options,
  onChange,
  searchPlaceholder = 'Type to search...',
}: {
  id: string
  label: string
  value: string
  options: SilkyOption[]
  onChange: (next: string) => void
  searchPlaceholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebouncedValue(query, 150)
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? options[0],
    [options, value],
  )

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.badge && o.badge.toLowerCase().includes(q)) ||
        (o.meta && o.meta.toLowerCase().includes(q)),
    )
  }, [options, debouncedQuery])

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 60)
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onEsc)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onEsc)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative flex flex-col gap-2">
      <label htmlFor={id} className="text-xs font-bold uppercase tracking-wider text-slate-600">
        {label}
      </label>

      {/* Solid, high-contrast clinical field button (zero transparency) */}
      <motion.button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        whileTap={{ scale: 0.994 }}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open
            ? 'border-primary ring-4 ring-primary/15'
            : 'border-slate-300 hover:border-primary/60 hover:bg-slate-50/60',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            {selected?.badge && (
              <span className="shrink-0 rounded-md bg-primary px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
                {selected.badge}
              </span>
            )}
            <span className="truncate text-sm font-semibold text-slate-900">
              {selected?.label ?? 'Select...'}
            </span>
          </div>
          {selected?.meta && (
            <span className="mt-1 block truncate text-xs text-slate-500">{selected.meta}</span>
          )}
        </div>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-slate-500 transition-transform duration-200',
            open && 'rotate-180 text-primary',
          )}
          aria-hidden="true"
        />
      </motion.button>

      {/* Solid crisp white menu panel — zero blur/mirror transparency */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)]"
          >
            {options.length > 6 && (
              <div className="border-b border-slate-200 bg-slate-50 p-2.5">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 size-4 text-slate-400" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <ul
              role="listbox"
              aria-labelledby={id}
              className="clinical-scroll max-h-72 divide-y divide-slate-100 overflow-y-auto bg-white p-1.5"
            >
              {filtered.length === 0 ? (
                <li className="px-4 py-8 text-center text-xs font-medium text-slate-500">
                  No matching entries found.
                </li>
              ) : (
                filtered.map((opt) => {
                  const isActive = opt.value === value
                  return (
                    <li key={opt.value} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(opt.value)
                          setOpen(false)
                        }}
                        className={cn(
                          'flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs transition-colors',
                          isActive
                            ? 'bg-primary/10 font-semibold text-primary'
                            : 'text-slate-800 hover:bg-slate-100',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2">
                            {opt.badge && (
                              <span
                                className={cn(
                                  'mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold',
                                  isActive
                                    ? 'bg-primary text-white'
                                    : 'bg-slate-200 text-slate-700',
                                )}
                              >
                                {opt.badge}
                              </span>
                            )}
                            <span className="leading-relaxed">{opt.label}</span>
                          </div>
                          {opt.meta && (
                            <span className="mt-1 block text-[11px] text-slate-500">{opt.meta}</span>
                          )}
                        </div>
                        {isActive && <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})
