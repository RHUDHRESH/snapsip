import type { NextConfig } from "next";

const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
const cloudRunApiUrl = process.env.CLOUD_RUN_API_URL?.trim().replace(/\/$/, "");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      `connect-src 'self'${allowedOrigin ? ` ${allowedOrigin}` : ""}`,
      "font-src 'self' data:",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["node:sqlite"],
  async rewrites() {
    // On Vercel frontend, set CLOUD_RUN_API_URL=https://snapsip-api-xxx.a.run.app
    // to reverse-proxy /api/* as first-party requests (keeps HttpOnly SameSite=Lax cookies & SSE seamless).
    if (!cloudRunApiUrl) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${cloudRunApiUrl}/api/:path*`,
      },
    ];
  },
  async headers() {
    const rules = [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];

    if (allowedOrigin) {
      rules.push({
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: allowedOrigin },
          { key: "Access-Control-Allow-Credentials", value: "true" },
          {
            key: "Access-Control-Allow-Methods",
            value: "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type, Authorization",
          },
        ],
      });
    }

    return rules;
  },
};

export default nextConfig;
