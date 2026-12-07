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
  searchPlaceholder = 'Search...',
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
  const [activeIdx, setActiveIdx] = useState(0)
  const debouncedQuery = useDebouncedValue(query, 100)
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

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
    setActiveIdx(0)
  }, [debouncedQuery, open])

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 40)
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0))
      } else if (e.key === 'Enter' && open && filtered[activeIdx]) {
        e.preventDefault()
        onChange(filtered[activeIdx].value)
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, filtered, activeIdx, onChange])

  useEffect(() => {
    if (!open || !listRef.current) return
    const item = listRef.current.children[activeIdx] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx, open])

  return (
    <div ref={rootRef} className="relative flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-slate-600">
        {label}
      </label>

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'group flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border bg-slate-50/70 px-4 py-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
          open
            ? 'border-primary bg-white ring-4 ring-primary/10'
            : 'border-slate-200 hover:border-slate-300 hover:bg-white',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            {selected?.badge && (
              <span className="shrink-0 rounded-lg bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                {selected.badge}
              </span>
            )}
            <span className="truncate text-sm font-semibold text-slate-900">
              {selected?.label ?? 'Select...'}
            </span>
          </div>
          {selected?.meta && (
            <span className="mt-0.5 block truncate text-xs text-slate-500">{selected.meta}</span>
          )}
        </div>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:text-slate-600',
            open && 'rotate-180 text-primary',
          )}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-15px_rgba(15,23,42,0.22)]"
          >
            {options.length > 5 && (
              <div className="border-b border-slate-100 bg-slate-50/80 p-2">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 size-3.5 text-slate-400" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-8 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 rounded-md p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <ul
              ref={listRef}
              role="listbox"
              aria-labelledby={id}
              className="clinical-scroll max-h-64 divide-y divide-slate-100/80 overflow-y-auto bg-white p-1.5"
            >
              {filtered.length === 0 ? (
                <li className="px-4 py-6 text-center text-xs text-slate-500">
                  No matches found.
                </li>
              ) : (
                filtered.map((opt, idx) => {
                  const isActive = opt.value === value
                  const isHighlighted = idx === activeIdx
                  return (
                    <li key={opt.value} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => {
                          onChange(opt.value)
                          setOpen(false)
                        }}
                        className={cn(
                          'flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors',
                          isActive
                            ? 'bg-primary/10 font-semibold text-primary'
                            : isHighlighted
                              ? 'bg-slate-100 text-slate-900'
                              : 'text-slate-700 hover:bg-slate-50',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2">
                            {opt.badge && (
                              <span
                                className={cn(
                                  'mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold',
                                  isActive
                                    ? 'bg-primary text-white'
                                    : 'bg-slate-100 text-slate-700',
                                )}
                              >
                                {opt.badge}
                              </span>
                            )}
                            <span className="leading-relaxed">{opt.label}</span>
                          </div>
                          {opt.meta && (
                            <span className="mt-0.5 block text-[11px] text-slate-500">{opt.meta}</span>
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
