'use client'

import { useEffect } from 'react'
import { registerOrHeartbeatDevice } from '@/lib/devices/connected-devices'
import { readCloudSession, subscribeCloudSession } from '@/lib/chats/cloud-client'

export function DevicePresenceWatcher() {
  useEffect(() => {
    let active = true
    let inFlight = false
    const heartbeat = async () => {
      if (!active || inFlight || document.visibilityState !== 'visible' || !readCloudSession()) return
      inFlight = true
      try { await registerOrHeartbeatDevice() } catch { /* Presence is best-effort while offline. */ }
      finally { inFlight = false }
    }
    const timer = window.setTimeout(() => void heartbeat(), 0)
    const interval = window.setInterval(() => void heartbeat(), 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void heartbeat() }
    const unsubscribe = subscribeCloudSession(() => {
      if (readCloudSession()) void heartbeat()
    })
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearTimeout(timer)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      unsubscribe()
    }
  }, [])
  return null
}
