/** Minimum length for passwords chosen by users and for the initial admin. */
export const MIN_PASSWORD_LENGTH = 8;

/** Placeholders that older copies of .env.example shipped; never accept them. */
const EXAMPLE_ADMIN_PASSWORDS = new Set(["change-me-before-first-start"]);

export class PasswordValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasswordValidationError";
  }
}

/** Return a user-facing password problem, or null when the password is acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (EXAMPLE_ADMIN_PASSWORDS.has(password)) {
    return "Password must not be the example value from .env.example";
  }
  return null;
}

/** Why ADMIN_PASSWORD cannot seed the initial administrator, or null when it can. */
export function initialAdminPasswordProblem(password: string): string | null {
  const problem = passwordProblem(password);
  return problem ? problem.replace("Password", "ADMIN_PASSWORD") : null;
}
