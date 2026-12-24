import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // The Supabase root certificate is read at runtime, so it must ship with the functions.
  outputFileTracingIncludes: { "/**": ["./certs/*"] },
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    },
  ],
};
export default config;
