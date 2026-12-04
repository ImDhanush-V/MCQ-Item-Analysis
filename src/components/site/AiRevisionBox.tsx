import { useEffect, useState } from 'react'
import { Check, Copy, RefreshCw, Sparkles } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { LiveConnectionBar } from '@/components/medqgen/LiveConnectionBar'
import { site } from '@/config'
import {
  extractItemComponent,
  fetchAiStatus,
  prefillQuestionText,
  requestItemRevision,
  type AiStatus,
  type RevisionResult,
} from '@/lib/ai'
import type { Analysis, ItemStat } from '@/lib/stats'

let cachedStatus: AiStatus | null = null
let inflight: Promise<AiStatus> | null = null
const listeners = new Set<(s: AiStatus) => void>()

export function useAiStatus() {
  const [status, setStatus] = useState<AiStatus | null>(cachedStatus)
  const refresh = async () => {
    inflight = fetchAiStatus(site.aiEndpoint).then((s) => {
      cachedStatus = s
      inflight = null
      listeners.forEach((fn) => fn(s))
      return s
    })
    await inflight
  }
  useEffect(() => {
    listeners.add(setStatus)
    if (!cachedStatus) {
      if (inflight) void inflight.then(setStatus)
      else void refresh()
    }
    return () => {
      listeners.delete(setStatus)
    }
  }, [])
  return { status, refresh }
}

type RunState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; result: RevisionResult; model?: string }
  | { kind: 'error'; message: string }

export function AiRevisionBox({ a, item }: { a: Analysis; item: ItemStat }) {
  const extracted = extractItemComponent(a, item)
  const { status, refresh } = useAiStatus()
  const [competency, setCompetency] = useState('')
  const [questionText, setQuestionText] = useState(() => prefillQuestionText(extracted))
  const [run, setRun] = useState<RunState>({ kind: 'idle' })
  const [copied, setCopied] = useState(false)

  const isWeakQuestion = item.action.level === 'warn' || item.action.level === 'bad'
  const itemAiConfigured = Boolean(status?.itemAnalysis?.configured ?? status?.configured)
  const itemAiModel = status?.itemAnalysis?.model ?? status?.model

  if (!isWeakQuestion) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-950">
        <span>
          <strong>{item.label}</strong> is performing well ({item.action.text}) — no replacement question needed.
        </span>
        <Badge variant="success" size="sm">Retain Question</Badge>
      </div>
    )
  }

  const handleRevise = async () => {
    setRun({ kind: 'loading' })
    try {
      const res = await requestItemRevision(site.aiEndpoint, {
        item: extracted,
        questionText,
        competency,
      })
      setRun({ kind: 'done', result: res.data, model: res.model })
    } catch (err) {
      setRun({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to generate revision recommendations.' })
    }
  }

  const copyDraft = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-background p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="size-4 text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold">Item Analysis AI — Suggest new question for {item.label}</p>
          {status !== null && (
            itemAiConfigured ? (
              <Badge variant="ok" size="sm">Item Analysis AI ready{itemAiModel ? ` (${itemAiModel})` : ''}</Badge>
            ) : (
              <Badge variant="warning" size="sm">Add ITEM_ANALYSIS_AI_API_KEY in .env</Badge>
            )
          )}
        </div>
      </div>

      <LiveConnectionBar onChanged={() => void refresh()} />

      {status && !itemAiConfigured && (
        <Alert variant="warning">
          <AlertTitle>Item Analysis AI key not set</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>Add <code className="rounded bg-muted px-1 py-0.5 text-xs">ITEM_ANALYSIS_AI_API_KEY=...</code> to <code className="rounded bg-muted px-1 py-0.5 text-xs">.env</code> locally (or configure Live AI above on static hosting).</span>
            <Button type="button" size="sm" variant="outline" onClick={refresh}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Re-check
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`comp-${item.index}`} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Topic / Competency note (optional)
          </label>
          <input
            id={`comp-${item.index}`}
            type="text"
            value={competency}
            onChange={(e) => setCompetency(e.target.value)}
            maxLength={400}
            placeholder="Optional topic or learning objective..."
            className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Item statistics sent to Item Analysis AI
          </span>
          <p className="flex min-h-9 items-center rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
            Key {item.key} · P = {item.difR}% ({item.responded}/{a.n} responded) · DI = {item.diR} · {item.nfdWhole.length} NFD{item.nfdWhole.length === 1 ? '' : 's'}{item.nfdWhole.length ? ` (${item.nfdWhole.join(', ')})` : ''}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`qtext-${item.index}`} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Question stem &amp; options (optional — paste for targeted revision advice)
        </label>
        <textarea
          id={`qtext-${item.index}`}
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          rows={3}
          maxLength={3000}
          placeholder="Paste the question stem and options A, B, C, D here for distractor and wording recommendations..."
          className="w-full rounded-md border border-input bg-background p-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="sm"
          onClick={handleRevise}
          loading={run.kind === 'loading'}
          disabled={!itemAiConfigured}
        >
          {run.kind !== 'loading' && <Sparkles className="size-3.5" aria-hidden="true" />}
          {run.kind === 'done' ? 'Suggest another replacement MCQ' : 'Suggest new question'}
        </Button>
        <span className="text-xs text-muted-foreground">Uses your isolated Item Analysis AI key. No student IDs or names leave your computer.</span>
      </div>

      {run.kind === 'loading' && (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </div>
      )}

      {run.kind === 'error' && (
        <Alert variant="destructive">
          <AlertTitle>Item Analysis AI failed</AlertTitle>
          <AlertDescription>{run.message}</AlertDescription>
        </Alert>
      )}

      {run.kind === 'done' && (
        <div className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4 text-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Psychometric diagnosis</p>
            <p className="mt-1 leading-relaxed">{run.result.diagnosis}</p>
          </div>

          {run.result.issues.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Key issues spotted</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {run.result.issues.map((issue, idx) => <li key={idx}>{issue}</li>)}
              </ul>
            </div>
          )}

          {run.result.recommendations.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">How to revise</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                {run.result.recommendations.map((rec, idx) => <li key={idx}>{rec}</li>)}
              </ol>
            </div>
          )}

          {run.result.revisedDraft && (
            <div className="rounded-md border bg-background p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Suggested revised MCQ draft</p>
                <Button type="button" size="sm" variant="outline" onClick={() => copyDraft(run.result.revisedDraft)}>
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copied ? 'Copied' : 'Copy draft'}
                </Button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{run.result.revisedDraft}</pre>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Generated via Item Analysis AI{run.model ? ` (${run.model})` : ''}. Review subject accuracy before using in an exam.
          </p>
        </div>
      )}
    </div>
  )
}
