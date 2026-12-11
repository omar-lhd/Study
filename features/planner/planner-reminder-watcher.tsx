'use client'

import { useEffect } from 'react'
import { toast } from 'sonner'
import { loadPlanner } from '@/lib/planner/service'

export function PlannerReminderWatcher() {
  useEffect(() => {
    let disposed = false
    let items: Awaited<ReturnType<typeof loadPlanner>>['items'] = []
    const notified = new Set<string>()

    const check = () => {
      const now = Date.now()
      for (const item of items) {
        if (!item.remind_at || item.status === 'completed' || Date.parse(item.remind_at) > now) continue
        const key = `${item.id}:${item.remind_at}`
        if (notified.has(key)) continue
        notified.add(key)
        try {
          const storageKey = `psc:planner-reminder:${key}`
          if (window.localStorage.getItem(storageKey)) continue
          const ar = document.documentElement.lang.toLowerCase().startsWith('ar')
          toast.info(ar ? `تذكير دراسي: ${item.title}` : `Study reminder: ${item.title}`)
          if ('Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification(ar ? 'تذكير دراسي' : 'Study reminder', { body: item.title, tag: storageKey })
            } catch { /* In-app toast remains available when OS notifications are blocked. */ }
          }
          window.localStorage.setItem(storageKey, '1')
        } catch { /* Keep in-memory de-duplication when browser storage is unavailable. */ }
      }
    }

    const refresh = async () => {
      try {
        const result = await loadPlanner()
        if (disposed) return
        items = result.items
        check()
      } catch { /* Planner may be unavailable until its database migration is deployed. */ }
    }

    void refresh()
    const refreshTimer = window.setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) void refresh() }, 5 * 60_000)
    const checkTimer = window.setInterval(check, 60_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    window.addEventListener('online', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      disposed = true
      window.clearInterval(refreshTimer)
      window.clearInterval(checkTimer)
      window.removeEventListener('online', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return null
}
