const { withSentryConfig } = require("@sentry/nextjs/config");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Earlier versions of watching a site. Nothing links to them now.
  redirects: async () => ["/schedules", "/monitoring", "/visibility"].map(source => ({ source, destination: "/watch", permanent: false })),
};

module.exports = withSentryConfig(nextConfig, {
  // Sourcemap upload is skipped automatically when SENTRY_AUTH_TOKEN is unset.
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  disableLogger: true,
});
