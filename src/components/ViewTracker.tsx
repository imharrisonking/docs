import { useEffect } from 'react'

export function ViewTracker({ slug }: { slug: string }) {
  useEffect(() => {
    if (import.meta.env.DEV) return

    const viewId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

    let recorded = false
    let visibleSince: number | null =
      document.visibilityState === 'visible' ? Date.now() : null
    let lastPage: number | null = null

    const controller = new AbortController()

    void fetch('/api/events/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        viewId,
        slug,
        referrer: document.referrer || null,
      }),
      keepalive: true,
      signal: controller.signal,
    })
      .then((res) =>
        res.ok ? (res.json() as Promise<{ recorded?: boolean }>) : null,
      )
      .then((data) => {
        if (data?.recorded) {
          recorded = true
        }
      })
      .catch(() => {
        // Telemetry failures must never impact reading the document.
      })

    function flushActiveTime() {
      if (visibleSince === null) return
      const deltaMs = Date.now() - visibleSince
      visibleSince = null

      if (!recorded || deltaMs < 500) return

      const payload = JSON.stringify({
        viewId,
        slug,
        deltaMs,
        ...(lastPage !== null ? { pageNumber: lastPage } : {}),
      })

      if (typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' })
        navigator.sendBeacon('/api/events/heartbeat', blob)
      } else {
        void fetch('/api/events/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {})
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        flushActiveTime()
      } else if (document.visibilityState === 'visible') {
        visibleSince = Date.now()
      }
    }

    function onPageHide() {
      flushActiveTime()
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return
      const data = event.data as { type?: unknown; pageNumber?: unknown } | null
      if (
        data?.type === 'doc:page' &&
        typeof data.pageNumber === 'number' &&
        Number.isFinite(data.pageNumber) &&
        data.pageNumber >= 1
      ) {
        lastPage = Math.trunc(data.pageNumber)
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('message', onMessage)

    return () => {
      flushActiveTime()
      controller.abort()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('message', onMessage)
    }
  }, [slug])

  return null
}
