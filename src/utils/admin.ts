export const ADMIN_EMAIL = 'cyberelites03@gmail.com';

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function isVerifiedAdminSession(
  user?: { email?: string | null; emailVerified?: boolean | null } | null
): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified === true && isAdminEmail(user.email));
}
