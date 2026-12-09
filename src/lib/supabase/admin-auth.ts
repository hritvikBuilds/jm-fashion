import type { User } from "@supabase/supabase-js";

function parseAllowedAdminEmails(): Set<string> | null {
  const raw = process.env.ADMIN_ALLOWED_EMAILS?.trim();
  if (!raw) return null;

  const emails = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  return emails.length > 0 ? new Set(emails) : null;
}

/**
 * Verifies that a Supabase Auth user is eligible for counter admin access.
 * Blocks anonymous sessions (which still carry role="authenticated") and enforces
 * ADMIN_ALLOWED_EMAILS when configured on the server.
 */
export function isAuthorizedAdminUser(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.is_anonymous === true) return false;

  const email = user.email?.trim().toLowerCase();
  if (!email) return false;

  const allowedEmails = parseAllowedAdminEmails();
  if (!allowedEmails) {
    return true;
  }

  if (!user.email_confirmed_at) {
    return false;
  }

  return allowedEmails.has(email);
}
