/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
          // Kept report-only for now: enforcing needs a per-request nonce for
          // Next.js inline hydration scripts and `'unsafe-eval'` in dev, which
          // would otherwise break the preview. The policy below already closes
          // the high-risk escapes (plugins, base tag, form targets, off-origin
          // data connections) so violations surface before switching to enforce.
          {
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'self'",
          },
        ],
      },
    ]
  },
  async redirects() {
    return [{ source: "/week", destination: "/stats", permanent: true }]
  },
}

export default nextConfig
