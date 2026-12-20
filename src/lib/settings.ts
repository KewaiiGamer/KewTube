import "server-only";

import { query } from "./db";
import type {
  AppSettingsRow,
  FilePotSettings,
  FilePotSettingsInput,
  FilePotSettingsStatus,
} from "./types";

export const FILEPOT_SETTINGS_KEY = "filepot_s3";

function environmentBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") return fallback;
  return !["0", "false", "no", "off"].includes(value.trim().toLowerCase());
}

function environmentSettings(): FilePotSettings {
  return {
    endpoint: process.env.FILEPOT_ENDPOINT?.trim() ?? "",
    bucket: process.env.FILEPOT_BUCKET?.trim() ?? "",
    region: process.env.FILEPOT_REGION?.trim() || "us-east-1",
    accessKey: process.env.FILEPOT_ACCESS_KEY?.trim() ?? "",
    secretKey: process.env.FILEPOT_SECRET_KEY ?? "",
    pathStyle: environmentBoolean(process.env.FILEPOT_PATH_STYLE, true),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function stringField(record: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return undefined;
}

function storedSettings(value: unknown): FilePotSettingsInput {
  const record = asRecord(value);
  const pathStyle = record.pathStyle ?? record.path_style;
  return {
    endpoint: stringField(record, "endpoint"),
    bucket: stringField(record, "bucket"),
    region: stringField(record, "region"),
    accessKey: stringField(record, "accessKey", "access_key"),
    secretKey: stringField(record, "secretKey", "secret_key"),
    pathStyle: typeof pathStyle === "boolean" ? pathStyle : undefined,
  };
}

function mergeSettings(
  current: FilePotSettings,
  input: FilePotSettingsInput,
): FilePotSettings {
  return {
    endpoint: input.endpoint !== undefined ? input.endpoint.trim() : current.endpoint,
    bucket: input.bucket !== undefined ? input.bucket.trim() : current.bucket,
    region: input.region !== undefined ? input.region.trim() || "us-east-1" : current.region,
    accessKey: input.accessKey !== undefined ? input.accessKey.trim() : current.accessKey,
    secretKey: input.secretKey !== undefined ? input.secretKey : current.secretKey,
    pathStyle: input.pathStyle !== undefined ? input.pathStyle : current.pathStyle,
  };
}

function validateSettings(settings: FilePotSettings): void {
  if (settings.endpoint) {
    let endpoint: URL;
    try {
      endpoint = new URL(settings.endpoint);
    } catch {
      throw new Error("FilePot endpoint must be a valid HTTP(S) URL");
    }
    if (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") {
      throw new Error("FilePot endpoint must be a valid HTTP(S) URL");
    }
  }
  if (/\s/.test(settings.bucket)) throw new Error("FilePot bucket cannot contain whitespace");
  if (/\s/.test(settings.region)) throw new Error("FilePot region cannot contain whitespace");
}

export function isFilePotConfigured(settings: FilePotSettings): boolean {
  return Boolean(
    settings.endpoint &&
      settings.bucket &&
      settings.accessKey &&
      settings.secretKey,
  );
}

/**
 * Read the admin-managed S3 configuration, falling back to environment
 * defaults. Database failures deliberately fall back as well so a media
 * request can still report `not_configured` instead of breaking metadata
 * backup. Saves always require PostgreSQL and propagate their errors.
 */
export async function getFilePotSettings(): Promise<FilePotSettings> {
  const defaults = environmentSettings();
  if (!process.env.DATABASE_URL) return defaults;
  try {
    const rows = await query<AppSettingsRow>(
      "SELECT key, value, created_at, updated_at FROM app_settings WHERE key = $1 LIMIT 1",
      [FILEPOT_SETTINGS_KEY],
    );
    if (!rows[0]) return defaults;
    return mergeSettings(defaults, storedSettings(rows[0].value));
  } catch {
    return defaults;
  }
}

/** Persist a complete or partial FilePot configuration without exposing its secret. */
export async function saveFilePotSettings(
  input: FilePotSettingsInput,
): Promise<FilePotSettings> {
  const current = await getFilePotSettings();
  const settings = mergeSettings(current, input);
  validateSettings(settings);
  await query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [FILEPOT_SETTINGS_KEY, JSON.stringify(settings)],
  );
  return settings;
}

/** Browser-safe status: the secret key itself is never included. */
export async function getFilePotSettingsStatus(): Promise<FilePotSettingsStatus> {
  const settings = await getFilePotSettings();
  return {
    configured: isFilePotConfigured(settings),
    endpoint: settings.endpoint,
    bucket: settings.bucket,
    region: settings.region,
    accessKey: settings.accessKey,
    hasSecretKey: Boolean(settings.secretKey),
    pathStyle: settings.pathStyle,
  };
}

export function toFilePotSettingsStatus(
  settings: FilePotSettings,
): FilePotSettingsStatus {
  return {
    configured: isFilePotConfigured(settings),
    endpoint: settings.endpoint,
    bucket: settings.bucket,
    region: settings.region,
    accessKey: settings.accessKey,
    hasSecretKey: Boolean(settings.secretKey),
    pathStyle: settings.pathStyle,
  };
}
