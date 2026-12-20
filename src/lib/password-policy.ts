/** Minimum length for passwords chosen at registration and for the initial admin. */
export const MIN_PASSWORD_LENGTH = 8;

/** Placeholders that older copies of .env.example shipped; never accept them. */
const EXAMPLE_ADMIN_PASSWORDS = new Set(["change-me-before-first-start"]);

/** Why ADMIN_PASSWORD cannot seed the initial administrator, or null when it can. */
export function initialAdminPasswordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (EXAMPLE_ADMIN_PASSWORDS.has(password)) {
    return "ADMIN_PASSWORD must not be the example value from .env.example";
  }
  return null;
}
