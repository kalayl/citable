// Database configuration must never silently activate an email provider.
export function authEmailApproved(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTH_EMAIL_ENABLED === 'true' && Boolean(env.EMAIL_FROM?.trim()) &&
    Boolean(env.AUTH_RESEND_KEY || env.RESEND_API_KEY) && Boolean(env.POSTGRES_URL || env.DATABASE_URL);
}
