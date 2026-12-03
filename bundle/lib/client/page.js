/** Settings page component: edit limits and watch live permit counts. */

/** @typedef {{ defaultLimit: number, providers: Record<string, number> }} Limits */
/** @typedef {{ active: number, queued: number }} ProviderStats */

/** Shared control styling on host theme tokens. */
const styles = {
  page: { display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 640 },
  heading: { fontSize: 18, fontWeight: 600, color: 'var(--dsw-alias-label-primary)', margin: 0 },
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
 * @param {string} raw field value.
 * @param {number} min inclusive lower bound.
 * @param {number} max inclusive upper bound.
 * @returns {number | null} parsed limit or null when invalid.
 */
function parseLimit(raw, min, max) {
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) return null
  return value
}

/**
 * @param {object} props
 * @param {(name: string) => string} props.t locale translator bound to the plugin namespace.
 * @param {{ llmConcurrency: { getLimits: () => Promise<any>, saveLimits: (input: any) => Promise<any>, stats: () => Promise<any> } }} props.remote Client remote service.
 * @returns {any} settings page element.
 */
export function createLimitsPage(React) {
  const { useState, useEffect, useCallback } = React

  function LimitsPage({ t, remote }) {
    /** @type {[Limits | null, any]} */
    const [limits, setLimits] = useState(null)
    /** @type {[Record<string, ProviderStats>, any]} */
    const [stats, setStats] = useState({})
    /** @type {[string | null, any]} */
    const [status, setStatus] = useState(null)
    /** @type {[boolean, any]} */
    const [saving, setSaving] = useState(false)
    /** @type {[string | null, any]} */
    const [loadError, setLoadError] = useState(null)

    const reload = useCallback(async () => {
      try {
        const [current, live] = await Promise.all([remote.llmConcurrency.getLimits(), remote.llmConcurrency.stats()])
        setLimits({ defaultLimit: current.defaultLimit, providers: current.providers })
        setStats(live)
        setLoadError(null)
      } catch (error) {
        setLoadError(String(error?.message ?? error))
      }
    }, [remote])

    useEffect(() => {
      void reload()
    }, [reload])

    const rows = limits === undefined ? [] : Object.entries(limits?.providers ?? {})

    const save = async () => {
      if (limits === null) return
      const defaultLimit = parseLimit(String(limits.defaultLimit), 1, 1000)
      if (defaultLimit === null) {
        setStatus('errorDefault')
        return
      }
      const providers = {}
      for (const [provider, value] of rows) {
        if (provider.trim() === '' && value === '') continue
        const limit = parseLimit(String(value), 1, 1000)
        if (limit === null || provider.trim() === '') {
          setStatus('errorProvider')
          return
        }
        if (Object.hasOwn(providers, provider)) {
          setStatus('errorDuplicate')
          return
        }
        providers[provider] = limit
      }
      setSaving(true)
      setStatus(null)
      try {
        await remote.llmConcurrency.saveLimits({ defaultLimit, providers })
        setStatus('saved')
        await reload()
      } catch (error) {
        setStatus(`error:${String(error?.message ?? error)}`)
      } finally {
        setSaving(false)
      }
    }

    if (limits === null && loadError === null) {
      return React.createElement('div', { style: styles.page }, React.createElement('p', { style: styles.text }, t('loading')))
    }

    return React.createElement('div', { style: styles.page },
      React.createElement('h2', { style: styles.heading }, t('section-title')),
      React.createElement('p', { style: styles.text }, t('page-description')),
      loadError !== null && React.createElement('p', { style: { ...styles.status, ...styles.error } }, t('loadFailed') + ' ' + loadError),
      React.createElement('div', { style: styles.card },
        React.createElement('label', {},
          React.createElement('span', { style: styles.label }, t('defaultLimit')),
          React.createElement('input', {
            type: 'number', min: 1, max: 1000, step: 1,
            style: { ...styles.input, ...styles.numberInput },
            value: limits?.defaultLimit ?? '',
            onChange: (event) => setLimits((prev) => ({ ...prev, defaultLimit: event.target.value })),
          }),
        ),
        React.createElement('span', { style: styles.text }, t('providers')),
        rows.length === 0 && React.createElement('p', { style: styles.text }, t('providers-empty')),
        ...rows.map(([provider, value], index) => React.createElement('div', { key: index, style: styles.row },
          React.createElement('input', {
            style: { ...styles.input, ...styles.providerId },
            value: provider,
            placeholder: t('providerId'),
            onChange: (event) => setLimits((prev) => {
              const entries = Object.entries(prev.providers)
              entries[index] = [event.target.value, entries[index][1]]
              return { ...prev, providers: Object.fromEntries(entries) }
            }),
          }),
          React.createElement('input', {
            type: 'number', min: 1, max: 1000, step: 1,
            style: { ...styles.input, ...styles.numberInput },
            value: value,
            onChange: (event) => setLimits((prev) => {
              const entries = Object.entries(prev.providers)
              entries[index] = [entries[index][0], event.target.value]
              return { ...prev, providers: Object.fromEntries(entries) }
            }),
          }),
          React.createElement('button', {
            type: 'button',
            style: styles.button,
            'aria-label': t('removeProvider'),
            onClick: () => setLimits((prev) => {
              const entries = Object.entries(prev.providers)
              entries.splice(index, 1)
              return { ...prev, providers: Object.fromEntries(entries) }
            }),
          }, '×'),
        )),
        React.createElement('div', { style: styles.row },
          React.createElement('button', {
            type: 'button',
            style: styles.button,
            onClick: () => setLimits((prev) => ({ ...prev, providers: { ...prev.providers, '': '' } })),
          }, t('addProvider')),
        ),
        React.createElement('div', { style: styles.row },
          React.createElement('button', {
            type: 'button',
            style: { ...styles.button, ...styles.primary },
            disabled: saving,
            onClick: () => void save(),
          }, saving ? t('saving') : t('save')),
          status === 'saved' && React.createElement('span', { style: { ...styles.status, ...styles.success } }, t('saved')),
          status === 'errorDefault' && React.createElement('span', { style: { ...styles.status, ...styles.error } }, t('errorDefault')),
          status === 'errorProvider' && React.createElement('span', { style: { ...styles.status, ...styles.error } }, t('errorProvider')),
          status === 'errorDuplicate' && React.createElement('span', { style: { ...styles.status, ...styles.error } }, t('errorDuplicate')),
          typeof status === 'string' && status.startsWith('error:') &&
            React.createElement('span', { style: { ...styles.status, ...styles.error } }, status.slice(6)),
        ),
      ),
      React.createElement('div', { style: styles.card },
        React.createElement('div', { style: styles.row },
          React.createElement('h3', { style: { ...styles.heading, fontSize: 15 } }, t('stats-title')),
          React.createElement('button', {
            type: 'button', style: styles.button,
            onClick: () => void reload(),
          }, t('refresh')),
        ),
        Object.keys(stats).length === 0
          ? React.createElement('p', { style: styles.text }, t('stats-empty'))
          : React.createElement('table', { style: styles.table },
              React.createElement('thead', {}, React.createElement('tr', {},
                React.createElement('th', { style: styles.th }, t('stats-provider')),
                React.createElement('th', { style: styles.th }, t('stats-running')),
                React.createElement('th', { style: styles.th }, t('stats-queued')),
              )),
              React.createElement('tbody', {}, ...Object.entries(stats).map(([provider, value]) =>
                React.createElement('tr', { key: provider },
                  React.createElement('td', { style: styles.td }, provider),
                  React.createElement('td', { style: styles.td }, String(value.active)),
                  React.createElement('td', { style: styles.td }, String(value.queued)),
                ))),
            ),
      ),
    )
  }

  return LimitsPage
}
