import { NextResponse } from "next/server";

import {
  ApiValidationError,
  readJsonObject,
  requiredString,
  withSessionAccess,
} from "../../../lib/api";
import { createApiKey, listApiKeys } from "../../../lib/api-keys";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(): Promise<Response> {
  return withSessionAccess(async (user) => {
    const apiKeys = await listApiKeys(user.id);
    return NextResponse.json({ apiKeys }, { headers: NO_STORE });
  });
}

export async function POST(request: Request): Promise<Response> {
  return withSessionAccess(async (user) => {
    const body = await readJsonObject(request);
    const name = requiredString(body, "name");
    if (name.length > 80) {
      throw new ApiValidationError("name must be 80 characters or fewer");
    }
    const apiKey = await createApiKey(user.id, name);
    return NextResponse.json({ apiKey }, { status: 201, headers: NO_STORE });
  });
}
