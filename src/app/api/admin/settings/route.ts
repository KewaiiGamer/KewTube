import { NextResponse, type NextRequest } from "next/server";

import { AuthError, requireAdmin } from "@/lib/auth";
import { testFilePotConnection } from "@/lib/media";
import {
  getFilePotSettings,
  getFilePotSettingsStatus,
  saveFilePotSettings,
  toFilePotSettingsStatus,
} from "@/lib/settings";
import type { FilePotSettings, FilePotSettingsInput } from "@/lib/types";

const STRING_FIELDS = ["endpoint", "bucket", "region", "accessKey", "secretKey"] as const;

function parseSettingsInput(value: unknown): FilePotSettingsInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected a JSON object");
  }
  const record = value as Record<string, unknown>;
  const input: FilePotSettingsInput = {};

  for (const field of STRING_FIELDS) {
    if (record[field] === undefined) continue;
    if (typeof record[field] !== "string") {
      throw new Error(`${field} must be a string`);
    }
    input[field] = record[field] as string;
  }
  if (record.pathStyle !== undefined) {
    if (typeof record.pathStyle !== "boolean") {
      throw new Error("pathStyle must be a boolean");
    }
    input.pathStyle = record.pathStyle;
  }
  return input;
}

function authError(error: unknown): NextResponse | null {
  if (!(error instanceof AuthError)) return null;
  return NextResponse.json({ error: error.message }, { status: error.status });
}

function serverError(error: unknown): NextResponse {
  console.error("FilePot settings request failed", error);
  return NextResponse.json({ error: "Unable to update FilePot settings" }, { status: 500 });
}

function isValidationError(error: unknown): boolean {
  return error instanceof Error && /FilePot (endpoint|bucket|region)|must be a/.test(error.message);
}

function mergeSettings(
  current: FilePotSettings,
  input: FilePotSettingsInput,
): FilePotSettings {
  return {
    endpoint: input.endpoint ?? current.endpoint,
    bucket: input.bucket ?? current.bucket,
    region: input.region ?? current.region,
    accessKey: input.accessKey ?? current.accessKey,
    secretKey: input.secretKey ?? current.secretKey,
    pathStyle: input.pathStyle ?? current.pathStyle,
  };
}

export async function GET(): Promise<NextResponse> {
  try {
    await requireAdmin();
    return NextResponse.json(await getFilePotSettingsStatus(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return authError(error) ?? serverError(error);
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    await requireAdmin();
  } catch (error) {
    return authError(error) ?? serverError(error);
  }

  let input: FilePotSettingsInput;
  try {
    input = parseSettingsInput(await request.json());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid JSON body" },
      { status: 400 },
    );
  }

  try {
    const settings = await saveFilePotSettings(input);
    return NextResponse.json(toFilePotSettingsStatus(settings));
  } catch (error) {
    const authResponse = authError(error);
    if (authResponse) return authResponse;
    if (isValidationError(error)) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Invalid settings" },
        { status: 400 },
      );
    }
    return serverError(error);
  }
}

/** Test either the saved configuration or the submitted, not-yet-saved values. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    await requireAdmin();
  } catch (error) {
    return authError(error) ?? serverError(error);
  }

  let input: FilePotSettingsInput = {};
  try {
    const body = await request.json().catch(() => ({}));
    input = parseSettingsInput(body);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid JSON body" },
      { status: 400 },
    );
  }

  try {
    const settings = mergeSettings(await getFilePotSettings(), input);
    const result = await testFilePotConnection(settings);
    return NextResponse.json({
      ...result,
      settings: toFilePotSettingsStatus(settings),
    });
  } catch (error) {
    return authError(error) ?? serverError(error);
  }
}
