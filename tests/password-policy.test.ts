import { describe, expect, it } from "vitest";

import { apiErrorResponse } from "../src/lib/api";
import { MIN_PASSWORD_LENGTH, PasswordValidationError, passwordProblem } from "../src/lib/password-policy";

describe("password policy", () => {
  it("rejects short and example passwords", () => {
    expect(passwordProblem("x".repeat(MIN_PASSWORD_LENGTH - 1))).toMatch(/at least 8/);
    expect(passwordProblem("change-me-before-first-start")).toMatch(/example value/);
    expect(passwordProblem("a long and private passphrase")).toBeNull();
  });

  it("maps password validation failures to HTTP 400", async () => {
    const response = apiErrorResponse(new PasswordValidationError("Password is too short"));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Password is too short" });
  });
});
