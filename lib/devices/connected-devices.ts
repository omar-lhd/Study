import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'

const DEVICE_KEY_STORAGE = 'nafas:connected-device-id:v1'
const DEVICE_NAME_STORAGE = 'nafas:connected-device-name:v1'

export function saveDeviceDisplayName(name: string): void {
  window.localStorage.setItem(DEVICE_NAME_STORAGE, name.trim().slice(0, 40))
}

export type DeviceKind = 'mobile' | 'tablet' | 'desktop'
export type ConnectedDevice = {
  id: string
  device_key: string
  device_type: DeviceKind
  device_name: string
  user_agent: string
  last_seen_at: string
  signed_out_at: string | null
  created_at: string
}

export function getDeviceKey(): string {
  let key = window.localStorage.getItem(DEVICE_KEY_STORAGE)
  if (!key) {
    key = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : 'nafas-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
    window.localStorage.setItem(DEVICE_KEY_STORAGE, key)
  }
  return key
}

export function detectDevice(): { type: DeviceKind; name: string } {
  const ua = navigator.userAgent || ''
  const platform = navigator.platform || ''
  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
  const isMobile = !isTablet && (/Android|iPhone|iPod|Mobile|IEMobile|Windows Phone/i.test(ua) || /iPhone|iPod|Android/i.test(platform))
  if (!isMobile && !isTablet) return { type: 'desktop', name: /Mac/i.test(platform) ? 'Mac' : /Win/i.test(platform) ? 'Windows PC' : 'Computer' }

  const brand = ua.match(/(Samsung|SM-[A-Z0-9-]+|Infinix|X6885|X6886|X6871|X6837|Xiaomi|Redmi|POCO|OPPO|vivo|HUAWEI|HONOR|OnePlus|Pixel|Motorola|TECNO|itel)/i)?.[0]
  const normalizedBrand = brand?.toUpperCase().startsWith('SM-') ? 'Samsung' : /^X688[0-9]/i.test(brand ?? '') ? 'Infinix' : brand
  const name = normalizedBrand
    ? normalizedBrand.charAt(0).toUpperCase() + normalizedBrand.slice(1)
    : /iPad/i.test(ua) ? 'iPad' : /iPhone/i.test(ua) ? 'iPhone' : isTablet ? 'Android Tablet' : 'Android Phone'
  return { type: isTablet ? 'tablet' : 'mobile', name }
}

export async function registerOrHeartbeatDevice(deviceName?: string): Promise<void> {
  const session = await getValidCloudSession()
  const key = getDeviceKey()
  const detected = detectDevice()
  const savedName = window.localStorage.getItem(DEVICE_NAME_STORAGE) || ''
  const name = (deviceName ?? savedName ?? detected.name).trim().slice(0, 40) || detected.name
  await cloudRest('nafas_devices?on_conflict=user_id,device_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      user_id: session.user.id,
      device_key: key,
      device_type: detected.type,
      device_name: name,
      user_agent: navigator.userAgent.slice(0, 500),
      last_seen_at: new Date().toISOString(),
      signed_out_at: null,
    }),
  })
}

export async function markCurrentDeviceSignedOut(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    const session = await getValidCloudSession()
    const key = getDeviceKey()
    await cloudRest('nafas_devices?user_id=eq.' + encodeURIComponent(session.user.id) + '&device_key=eq.' + encodeURIComponent(key), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ signed_out_at: new Date().toISOString(), last_seen_at: new Date().toISOString() }),
    })
  } catch {
    // Sign-out must remain available even if the device registry is offline.
  }
}
