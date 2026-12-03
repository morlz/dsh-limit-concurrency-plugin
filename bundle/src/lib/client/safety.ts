/** Defensive helpers that keep the Settings section from ever rendering blank. */

import type { ComponentType, ReactNode } from 'react'

/** Milliseconds a Remote call may take before the page reports a load failure. */
export const REMOTE_TIMEOUT_MS = 8000

/**
 * Reset the scroll offset of the nearest vertically scrollable ancestor.
 * The Settings shell keeps its scroll position across section switches, so a
 * short page mounted under a long section's deep scroll reads as a blank pane.
 * @param node the page root element.
 */
export function resetScrollAncestor(node: Element | null): void {
  let ancestor = node?.parentElement ?? null
  while (ancestor !== null) {
    const overflowY = window.getComputedStyle(ancestor).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll') {
      if (ancestor.scrollTop !== 0) ancestor.scrollTop = 0
      return
    }
    ancestor = ancestor.parentElement
  }
  const root = document.scrollingElement
  if (root !== null && root.scrollTop !== 0) root.scrollTop = 0
}

/**
 * Reject when a promise does not settle in time, so a hung Remote call shows
 * an error line instead of an eternal loading state.
 * @param pending the promise to await.
 * @param ms timeout budget in milliseconds.
 * @returns the settled value, or a timeout rejection.
 */
export async function withTimeout<T>(pending: Promise<T>, ms: number = REMOTE_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { reject(new Error(`request timed out after ${ms} ms`)) }, ms)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Rendered state of the guard: the last caught failure, if any. */
interface GuardState {
  failure: string | undefined
}

/**
 * Build a React error boundary that paints render failures as visible text.
 * @param React the React namespace from the browser module table.
 * @returns a class component wrapping its children.
 */
export function createRenderGuard(React: typeof import('react')): ComponentType<{ readonly children?: ReactNode }> {
  const { createElement: h } = React

  class RenderGuard extends React.Component<{ readonly children?: ReactNode }, GuardState> {
    public override state: GuardState = { failure: undefined }

    public static getDerivedStateFromError(error: unknown): GuardState {
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      return { failure: message }
    }

    public override render(): ReactNode {
      if (this.state.failure !== undefined) {
        return h('div', {
          style: { fontSize: 14, lineHeight: 1.5, color: 'var(--dsw-alias-state-error-primary)' },
        }, `LLM concurrency page failed to render: ${this.state.failure}`)
      }
      return this.props.children ?? null
    }
  }

  return RenderGuard
}
