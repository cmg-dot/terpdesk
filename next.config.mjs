/** @type {import('next').NextConfig} */
const nextConfig = {
  // A share link's address holds its secret: never send it on as a Referer, and keep it out of search engines.
  async headers() {
    return [
      {
        // The public landing page: sniffing off, a referrer that keeps the path private, and no use of the camera, microphone or location.
        source: "/",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // The launch film: its file name carries a version (terpdesk-launch-v1.mp4), so a browser may keep it for good. A new cut is a new name.
        source: "/videos/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/open-times/:token*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  experimental: {
    // Next 14 runs src/instrumentation.ts only with this flag. It installs the HIPAA log scrubber (src/lib/logScrub.ts).
    instrumentationHook: true,
    // Server Actions accept 1 MB by default. The interpreter workbook import allows files up to 5 MB (MAX_WORKBOOK_BYTES in
    // src/lib/workbookImport/types.ts), so the limit sits just above that. Only the import sends bodies this large.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
