import { useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { fmt } from '@/lib/format'
import { LETTERS } from '@/lib/text'
import { displayId } from '@/lib/tables'
import type { Analysis } from '@/lib/stats'
import type { Level, Rating } from '@/lib/types'

export const variantOf = (l: Level) => (l === 'good' ? 'success' : l === 'ok' ? 'ok' : l === 'warn' ? 'warning' : 'destructive') as 'success' | 'ok' | 'warning' | 'destructive'
export const RatingBadge = ({ r }: { r: Rating }) => <Badge variant={variantOf(r.level)}>{r.label}</Badge>

function Histogram({ a }: { a: Analysis }) {
  const W = 640, H = 240, L = 40, B = 36, T = 12, R = 12
  const max = Math.max(...a.histogram, 1)
  const bw = (W - L - R) / a.histogram.length
  const x = (v: number) => L + (v / a.k) * (W - L - R - bw) + bw / 2
  const every = Math.ceil(a.histogram.length / 14)
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bar chart of how many students achieved each total score from 0 to ${a.k}. Mean ${fmt(a.mean, 1)}.`} className="h-auto w-full">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={T + (H - B - T) * (1 - t)} y2={T + (H - B - T) * (1 - t)} className="stroke-border" strokeWidth="1" />
            <text x={L - 8} y={T + (H - B - T) * (1 - t) + 4} textAnchor="end" className="fill-muted-foreground" fontSize="12">{Math.round(max * t)}</text>
          </g>
        ))}
        {a.histogram.map((c, i) => {
          const h = (c / max) * (H - B - T)
          return (
            <g key={i}>
              <rect x={L + i * bw + 2} y={H - B - h} width={Math.max(bw - 4, 1)} height={h} rx="2" className="fill-primary/80 transition-colors"><title>{`Score ${i}: ${c} student${c === 1 ? '' : 's'}`}</title></rect>
              {i % every === 0 && <text x={L + i * bw + bw / 2} y={H - B + 18} textAnchor="middle" className="fill-muted-foreground" fontSize="12">{i}</text>}
            </g>
          )
        })}
        <line x1={x(a.mean)} x2={x(a.mean)} y1={T} y2={H - B} className="stroke-foreground" strokeWidth="1.5" strokeDasharray="4 3" />
        <text x={Math.min(x(a.mean) + 6, W - 70)} y={T + 12} className="fill-foreground" fontSize="12" fontWeight="600">Mean {fmt(a.mean, 1)}</text>
      </svg>
      <figcaption className="mt-2 text-sm text-muted-foreground">Number of students (vertical) at each total score out of {a.k} (horizontal).</figcaption>
    </figure>
  )
}

export function ItemAnalysisView({ a }: { a: Analysis }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Difficulty index P = correct answers ÷ total students × 100. The next tab shows the full working.</p>
      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Item</TableHead><TableHead>Key</TableHead><TableHead>Total students</TableHead><TableHead>Correct</TableHead><TableHead>Incorrect</TableHead><TableHead>Difficulty index P</TableHead><TableHead>Rating</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {a.items.map((i) => (
              <TableRow key={i.index}>
                <TableCell className="font-semibold">{i.label}</TableCell><TableCell>{i.key}</TableCell><TableCell>{a.n}</TableCell><TableCell>{i.correct}</TableCell><TableCell>{a.n - i.correct}</TableCell>
                <TableCell className="font-semibold">{fmt(i.difR, 1)}%</TableCell><TableCell><RatingBadge r={i.difRating} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

const STUDENT_PAGE_SIZE = 25

export function StudentsView({ a, hide }: { a: Analysis; hide: boolean }) {
  const [page, setPage] = useState(0)
  const rows = useMemo(
    () => [...a.students].sort((x, y) => a.order.indexOf(x.index) - a.order.indexOf(y.index)),
    [a],
  )
  const totalPages = Math.max(1, Math.ceil(rows.length / STUDENT_PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const visibleRows = rows.slice(safePage * STUDENT_PAGE_SIZE, (safePage + 1) * STUDENT_PAGE_SIZE)

  return (
    <div className="flex flex-col gap-4">
      <Card><CardHeader><CardTitle>Score distribution</CardTitle></CardHeader><CardContent><Histogram a={a} /></CardContent></Card>
      <p className="text-sm text-muted-foreground">Students ranked by total score. Equal scores share a rank and keep the order of your file.</p>
      <div className="max-h-[560px] overflow-auto rounded-lg border">
        <Table>
          <TableHeader><TableRow><TableHead>Rank</TableHead><TableHead>Student</TableHead><TableHead>Score</TableHead><TableHead>Percent</TableHead></TableRow></TableHeader>
          <TableBody>
            {visibleRows.map((s) => (
              <TableRow key={s.index}>
                <TableCell>{s.rank}</TableCell><TableCell className="font-medium">{displayId(a, s.index, hide)}</TableCell><TableCell>{s.total} / {a.k}</TableCell><TableCell>{fmt(s.percent, 1)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
            <span>Showing {safePage * STUDENT_PAGE_SIZE + 1}–{Math.min((safePage + 1) * STUDENT_PAGE_SIZE, rows.length)} of {rows.length} students</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded border bg-background px-2.5 py-1 font-medium text-foreground disabled:opacity-45">Previous</button>
              <span>Page {safePage + 1} / {totalPages}</span>
              <button type="button" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} className="rounded border bg-background px-2.5 py-1 font-medium text-foreground disabled:opacity-45">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function DistractorsView({ a }: { a: Analysis }) {
  const letters = LETTERS.slice(0, a.nOptions).split('')
  const text = a.dataset.optionText
  return (
    <div className="flex flex-col gap-4">
      {text && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Your students' answers were words, so each different answer was treated as one option, lettered in the order it first appears. This is the list:</p>
          <div className="max-h-72 overflow-auto rounded-xl border">
            <Table><TableHeader><TableRow><TableHead>Question</TableHead>{letters.map((l) => <TableHead key={l}>Option {l}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{a.items.map((i) => (<TableRow key={i.index}><TableCell className="font-semibold">{i.label}</TableCell>{letters.map((l, k) => <TableCell key={l} className={cn('min-w-[10rem] max-w-xs break-words', l === i.key && 'bg-success-soft font-semibold')}>{text[i.index]?.[k] ?? ''}</TableCell>)}</TableRow>))}</TableBody></Table>
          </div>
        </div>
      )}
      <div className="text-sm text-muted-foreground">Percentage of <strong>all {a.n} students</strong> who chose each option. <Badge variant="success">Green</Badge> is the correct answer. <Badge variant="destructive">Red</Badge> is a wrong option chosen by fewer than 5% (non-functional distractor).</div>
      <Table>
        <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Key</TableHead>{letters.map((l) => <TableHead key={l}>{l}</TableHead>)}<TableHead>Blank</TableHead><TableHead>Invalid</TableHead></TableRow></TableHeader>
        <TableBody>
          {a.items.map((i) => (
            <TableRow key={i.index}>
              <TableCell className="font-semibold">{i.label}</TableCell><TableCell>{i.key}</TableCell>
              {letters.map((l) => (
                i.optionPct[l] === undefined ? <TableCell key={l} className="text-muted-foreground">–</TableCell> : <TableCell key={l} className={cn(l === i.key ? 'bg-success-soft font-semibold' : i.optionPct[l] < 5 && 'bg-destructive-soft')}>{fmt(i.optionPct[l], 1)}%</TableCell>
              ))}
              <TableCell>{fmt((i.blank / a.n) * 100, 1)}%</TableCell><TableCell>{fmt((i.invalid / a.n) * 100, 1)}%</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
