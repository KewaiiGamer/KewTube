import { NextResponse } from "next/server";

import { requireSessionUser, requireUser } from "./auth";
import type { User } from "./types";

/** A client-correction error that should be returned as HTTP 400. */
export class ApiValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiValidationError";
  }
}

function errorRecord(error: unknown): Record<string, unknown> {
  return typeof error === "object" && error !== null
    ? (error as Record<string, unknown>)
    : {};
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  const message = errorRecord(error).message;
  return typeof message === "string" ? message : String(error);
}

function errorName(error: unknown): string {
  if (error instanceof Error) return error.name;
  const name = errorRecord(error).name;
  return typeof name === "string" ? name : "";
}

/** Convert route errors to consistent JSON responses without leaking stack traces. */
export function apiErrorResponse(error: unknown): NextResponse {
  const record = errorRecord(error);
  const name = errorName(error);
  const rawStatus = typeof record.status === "number" ? record.status : undefined;
  const message = errorMessage(error);

  if (name === "AuthError") {
    const status = rawStatus === 403 ? 403 : 401;
    return NextResponse.json({ error: message }, { status });
  }

  if (
    name === "ApiValidationError" ||
    name === "YouTubeUrlParseError" ||
    error instanceof SyntaxError
  ) {
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (name === "PasswordValidationError") {
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (name === "YouTubeApiError") {
    // YouTube quota/upstream failures are server errors at the application
    // boundary, while its validation/not-found responses remain useful to clients.
    const status = rawStatus === 400 || rawStatus === 404 ? rawStatus : 500;
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ error: message }, { status: 500 });
}

export async function withApiErrors(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/** Member APIs accept either a session cookie or an API key. */
export async function withMemberAccess(
  handler: (user: User) => Promise<Response>,
): Promise<Response> {
  return withApiErrors(async () => {
    const user = await requireUser();
    return handler(user);
  });
}

/** API-key management requires a browser session, not a bearer key. */
export async function withSessionAccess(
  handler: (user: User) => Promise<Response>,
): Promise<Response> {
  return withApiErrors(async () => {
    const user = await requireSessionUser();
    return handler(user);
  });
}

/** Read a JSON object, optionally allowing an empty body for simple actions. */
export async function readJsonObject(
  request: Request,
  options: { optional?: boolean } = {},
): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new ApiValidationError("Unable to read the request body");
  }

  if (!text.trim()) {
    if (options.optional) return {};
    throw new ApiValidationError("A JSON request body is required");
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ApiValidationError("Invalid JSON request body");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiValidationError("The JSON request body must be an object");
  }
  return value as Record<string, unknown>;
}

export function requiredString(
  body: Record<string, unknown>,
  key: string,
): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiValidationError(`${key} is required`);
  }
  return value.trim();
}

export function optionalBoolean(
  body: Record<string, unknown>,
  key: string,
  fallback: boolean,
): boolean {
  const value = body[key];
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw new ApiValidationError(`${key} must be a boolean`);
  }
  return value;
}

/** Backup failures are still returned with their job/result payload. */
export function backupResultResponse<T extends { status: string }>(
  result: T,
): NextResponse {
  return NextResponse.json(result, {
    status: result.status === "failed" ? 500 : 200,
  });
}
