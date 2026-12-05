/** Settings page component: edit limits and watch live permit counts. */

import type { CSSProperties, FC, FormEvent } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { LimitsSnapshot } from '../remote.js'
import type { SemaphoreStats } from '../semaphore.js'
import { createRenderGuard, resetScrollAncestor, withTimeout } from './safety.js'

/** One editable provider override row: `[providerId, limit]` as raw strings. */
type ProviderRow = [provider: string, limit: string]

/** Local form state; numeric fields stay strings while the user types. */
interface FormLimits {
  defaultLimit: string
  providers: ProviderRow[]
}

/** Client-side view of the mounted `llmConcurrency` Remote namespace. */
export interface LimitsRemote {
  getLimits(): Promise<RemoteResult<LimitsSnapshot>>
  saveLimits(input: LimitsSnapshot): Promise<RemoteResult<{ saved: true }>>
  stats(): Promise<RemoteResult<Record<string, SemaphoreStats>>>
}

/** Shared control styling on host theme tokens. */
const styles: Record<string, CSSProperties> = {
  page: { display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 640 },
  heading: { fontSize: 18, fontWeight: 600, color: 'var(--dsw-alias-label-primary)', margin: 0 },
  subheading: { fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary)', margin: 0 },
  text: { fontSize: 14, color: 'var(--dsw-alias-label-secondary)', margin: 0, lineHeight: 1.5 },
  card: {
    display: 'flex', flexDirection: 'column', gap: 12,
    padding: 16, borderRadius: 8,
    background: 'var(--dsw-alias-bg-layer-1)',
    border: '1px solid var(--dsw-alias-border-l1)',
  },
  row: { display: 'flex', alignItems: 'center', gap: 8 },
  label: { fontSize: 13, color: 'var(--dsw-alias-label-primary)', display: 'block', marginBottom: 4 },
  input: {
    fontSize: 13, padding: '6px 8px', borderRadius: 6,
    color: 'var(--dsw-alias-label-primary)',
    background: 'var(--dsw-alias-bg-base)',
    border: '1px solid var(--dsw-alias-border-l2)',
  },
  numberInput: { width: 88 },
  providerId: { flex: '1 1 auto', minWidth: 0 },
  button: {
    fontSize: 13, padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
    color: 'var(--dsw-alias-label-primary)',
    background: 'var(--dsw-alias-bg-layer-2)',
    border: '1px solid var(--dsw-alias-border-l2)',
  },
  primary: {
    color: 'var(--dsw-alias-bg-base)',
    background: 'var(--dsw-alias-brand-primary)',
    border: '1px solid transparent',
  },
  status: { fontSize: 13 },
  success: { color: 'var(--dsw-alias-state-success-primary)' },
  error: { color: 'var(--dsw-alias-state-error-primary)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: {
    textAlign: 'left', padding: '4px 8px', fontWeight: 600,
    color: 'var(--dsw-alias-label-secondary)',
    borderBottom: '1px solid var(--dsw-alias-border-l1)',
  },
  td: {
    padding: '4px 8px',
    borderBottom: '1px solid var(--dsw-alias-border-l1)',
    color: 'var(--dsw-alias-label-primary)',
  },
}

/**
 * Parse and validate an integer input field.
 * @param raw field value.
 * @param min inclusive lower bound.
 * @param max inclusive upper bound.
 * @returns parsed limit, or `undefined` when invalid.
 */
function parseLimit(raw: string, min: number, max: number): number | undefined {
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) return undefined
  return value
}

/** Locale translator bound to the plugin namespace. */
type Translator = (key: string) => string

/** Status line: a locale key, a raw error message, or the saved notice. */
type Status = 'saved' | 'errorDefault' | 'errorProvider' | 'errorDuplicate' | `error:${string}` | undefined

/**
 * Build the Settings page component for a React runtime.
 * @param React React namespace from the browser module table.
 * @returns the page component.
 */
export function createLimitsPage(React: typeof import('react')): FC<{ t: Translator; remote: LimitsRemote }> {
  const { useState, useEffect, useCallback, useLayoutEffect, useRef, createElement: h } = React

  function normalize(limits: LimitsSnapshot): FormLimits {
    return {
      defaultLimit: String(limits.defaultLimit),
      providers: Object.entries(limits.providers).map(([provider, value]) => [provider, String(value)]),
    }
  }

  function LimitsPage({ t, remote }: { t: Translator; remote: LimitsRemote }) {
    const [limits, setLimits] = useState<FormLimits | undefined>(undefined)
    const [stats, setStats] = useState<Record<string, SemaphoreStats>>({})
    const [status, setStatus] = useState<Status>(undefined)
    const [saving, setSaving] = useState(false)
    const [loadError, setLoadError] = useState<string | undefined>(undefined)
    const rootRef = useRef<HTMLDivElement | null>(null)

    // The Settings shell keeps its scroll position across section switches; a
    // short page under a long section's deep scroll reads as blank, so pull the
    // nearest scrollable ancestor back to the top whenever this page mounts.
    useLayoutEffect(() => {
      resetScrollAncestor(rootRef.current)
    }, [])

    const reload = useCallback(async () => {
      try {
        const current = await withTimeout(remote.getLimits())
        if (!current.ok) throw current.error
        const live = await withTimeout(remote.stats())
        if (!live.ok) throw live.error
        setLimits(normalize(current.value))
        setStats(live.value)
        setLoadError(undefined)
      } catch (error) {
        setLoadError(String((error as Error)?.message ?? error))
      }
    }, [remote])

    useEffect(() => {
      void reload()
    }, [reload])

    const setProviderRow = (index: number, patch: { provider?: string; limit?: string }) => {
      setLimits(prev => {
        if (prev === undefined) return prev
        const providers = prev.providers.slice()
        const row = providers[index]
        if (row === undefined) return prev
        providers[index] = [patch.provider ?? row[0], patch.limit ?? row[1]]
        return { ...prev, providers }
      })
    }

    const save = async () => {
      if (limits === undefined) return
      const defaultLimit = parseLimit(limits.defaultLimit, 1, 1000)
      if (defaultLimit === undefined) {
        setStatus('errorDefault')
        return
      }
      const providers: Record<string, number> = {}
      for (const [provider, raw] of limits.providers) {
        if (provider.trim() === '' && raw === '') continue
        const value = parseLimit(raw, 1, 1000)
        if (provider.trim() === '' || value === undefined) {
          setStatus('errorProvider')
          return
        }
        if (Object.hasOwn(providers, provider)) {
          setStatus('errorDuplicate')
          return
        }
        providers[provider] = value
      }
      setSaving(true)
      setStatus(undefined)
      try {
        const saved = await withTimeout(remote.saveLimits({ defaultLimit, providers }))
        if (!saved.ok) throw saved.error
        setStatus('saved')
        await reload()
      } catch (error) {
        setStatus(`error:${String((error as Error)?.message ?? error)}`)
      } finally {
        setSaving(false)
      }
    }

    if (limits === undefined && loadError === undefined) {
      return h('div', { ref: rootRef, style: styles.page }, h('p', { style: styles.text }, t('loading')))
    }

    // The load-failure branch renders the form shell without data; until
    // limits load, editing controls stay disabled instead of inert.
    const editable = limits !== undefined

    return h('div', { ref: rootRef, style: styles.page },
      h('h2', { style: styles.heading }, t('section-title')),
      h('p', { style: styles.text }, t('page-description')),
      loadError !== undefined && h('p', { style: { ...styles.status, ...styles.error } }, `${t('loadFailed')} ${loadError}`),
      h('div', { style: styles.card },
        h('label', {},
          h('span', { style: styles.label }, t('defaultLimit')),
          h('input', {
            type: 'number', min: 1, max: 1000, step: 1,
            style: { ...styles.input, ...styles.numberInput },
            value: limits?.defaultLimit ?? '',
            disabled: !editable,
            // Capture the raw value synchronously: React nulls `currentTarget`
            // as soon as the listener returns, and a state updater may run in
            // a later render pass where the event is already released.
            onChange: (event: FormEvent<HTMLInputElement>) => {
              const next = event.currentTarget.value
              setLimits(prev => (prev === undefined ? prev : { ...prev, defaultLimit: next }))
            },
          }),
        ),
        h('span', { style: styles.text }, t('providers')),
        (limits?.providers.length ?? 0) === 0 && h('p', { style: styles.text }, t('providers-empty')),
        ...(limits?.providers ?? []).map(([provider, value], index) => h('div', { key: index, style: styles.row },
          h('input', {
            style: { ...styles.input, ...styles.providerId },
            value: provider,
            placeholder: t('providerId'),
            'aria-label': t('providerId'),
            disabled: !editable,
            onChange: (event: FormEvent<HTMLInputElement>) => {
              const next = event.currentTarget.value
              setProviderRow(index, { provider: next })
            },
          }),
          h('input', {
            type: 'number', min: 1, max: 1000, step: 1,
            style: { ...styles.input, ...styles.numberInput },
            value: value,
            'aria-label': t('defaultLimit'),
            disabled: !editable,
            onChange: (event: FormEvent<HTMLInputElement>) => {
              const next = event.currentTarget.value
              setProviderRow(index, { limit: next })
            },
          }),
          h('button', {
            type: 'button',
            style: styles.button,
            disabled: !editable,
            'aria-label': t('removeProvider'),
            onClick: () => setLimits(prev => (prev === undefined ? prev : { ...prev, providers: prev.providers.filter((_, i) => i !== index) })),
          }, '×'),
        )),
        h('div', { style: styles.row },
          h('button', {
            type: 'button',
            style: styles.button,
            disabled: !editable,
            onClick: () => setLimits(prev => (prev === undefined ? prev : { ...prev, providers: [...prev.providers, ['', '']] })),
          }, t('addProvider')),
        ),
        h('div', { style: styles.row },
          h('button', {
            type: 'button',
            style: { ...styles.button, ...styles.primary },
            disabled: saving || !editable,
            onClick: () => void save(),
          }, saving ? t('saving') : t('save')),
          status === 'saved' && h('span', { style: { ...styles.status, ...styles.success } }, t('saved')),
          status === 'errorDefault' && h('span', { style: { ...styles.status, ...styles.error } }, t('errorDefault')),
          status === 'errorProvider' && h('span', { style: { ...styles.status, ...styles.error } }, t('errorProvider')),
          status === 'errorDuplicate' && h('span', { style: { ...styles.status, ...styles.error } }, t('errorDuplicate')),
          typeof status === 'string' && status.startsWith('error:') &&
            h('span', { style: { ...styles.status, ...styles.error } }, status.slice(6)),
        ),
      ),
      h('div', { style: styles.card },
        h('div', { style: styles.row },
          h('h3', { style: styles.subheading }, t('stats-title')),
          h('button', {
            type: 'button',
            style: styles.button,
            onClick: () => void reload(),
          }, t('refresh')),
        ),
        Object.keys(stats).length === 0
          ? h('p', { style: styles.text }, t('stats-empty'))
          : h('table', { style: styles.table },
              h('thead', {}, h('tr', {},
                h('th', { style: styles.th }, t('stats-provider')),
                h('th', { style: styles.th }, t('stats-running')),
                h('th', { style: styles.th }, t('stats-queued')),
                h('th', { style: styles.th }, t('stats-holders')),
                h('th', { style: styles.th }, t('stats-waiting')),
              )),
              h('tbody', {}, ...Object.entries(stats).map(([provider, value]) =>
                h('tr', { key: provider },
                  h('td', { style: styles.td }, provider),
                  h('td', { style: styles.td }, String(value.active)),
                  h('td', { style: styles.td }, String(value.queued)),
                  h('td', { style: styles.td }, value.holders.join(', ') || '—'),
                  h('td', { style: styles.td }, value.waiting.join(', ') || '—'),
                ))),
            ),
      ),
    )
  }

  // Paint any render failure as visible text instead of a blank settings pane.
  const RenderGuard = createRenderGuard(React)
  function GuardedLimitsPage(props: { t: Translator; remote: LimitsRemote }) {
    return h(RenderGuard, null, h(LimitsPage, props))
  }

  return GuardedLimitsPage
}
