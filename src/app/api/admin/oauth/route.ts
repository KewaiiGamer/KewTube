import { NextResponse, type NextRequest } from "next/server";

import { requireAdmin } from "@/lib/auth";
import {
  ApiValidationError,
  readJsonObject,
  requiredString,
  withApiErrors,
} from "@/lib/api";
import {
  OAUTH_PROVIDERS,
  getOAuthSettingsStatus,
  saveOAuthSettings,
  toOAuthSettingsStatus,
} from "@/lib/oauth-settings";
import type { OAuthProvider, OAuthSettingsInput } from "@/lib/types";

export async function GET(): Promise<Response> {
  return withApiErrors(async () => {
    await requireAdmin();
    return NextResponse.json(await getOAuthSettingsStatus(), { headers: { "Cache-Control": "no-store" } });
  });
}

export async function PUT(request: NextRequest): Promise<Response> {
  return withApiErrors(async () => {
    await requireAdmin();
    const body = await readJsonObject(request);
    const providerValue = requiredString(body, "provider");
    if (!OAUTH_PROVIDERS.includes(providerValue as OAuthProvider)) {
      throw new ApiValidationError("Unknown OAuth provider");
    }
    const provider = providerValue as OAuthProvider;
    const input: OAuthSettingsInput = {};
    for (const field of ["clientId", "clientSecret", "redirectUri"] as const) {
      const value = body[field];
      if (value === undefined) continue;
      if (typeof value !== "string") throw new ApiValidationError(`${field} must be a string`);
      input[field] = value;
    }
    const config = await saveOAuthSettings(provider, input);
    return NextResponse.json(toOAuthSettingsStatus(provider, config));
  });
}
