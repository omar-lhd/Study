const isAndroidExport = process.env.NAFAS_ANDROID_EXPORT === '1'

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(isAndroidExport
    ? { output: 'export', trailingSlash: true, images: { unoptimized: true } }
    : {
        async headers() {
          return [{ source: '/:path*', headers: securityHeaders }]
        },
        async rewrites() {
          return [{ source: '/study/sessions/:id', destination: '/study/session?id=:id' }]
        },
      }),
}

export default nextConfig
