function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function responseBodyText(body: unknown): Promise<string> {
  if (typeof body === "string") return body;
  if (body instanceof Uint8Array) return Buffer.from(body).toString("utf8");
  if (typeof body === "object" && body !== null) {
    const candidate = body as { transformToString?: () => Promise<string>; text?: () => Promise<string> };
    if (typeof candidate.transformToString === "function") return candidate.transformToString();
    if (typeof candidate.text === "function") return candidate.text();
    if (Symbol.asyncIterator in body) {
      let text = "";
      for await (const chunk of body as AsyncIterable<unknown>) text += String(chunk);
      return text;
    }
  }
  return "";
}

/** Include the HTTP status and raw response body when S3 returns HTML instead of XML. */
export async function describeS3Error(error: unknown): Promise<string> {
  const fallback = errorMessage(error);
  const response = asRecord(asRecord(error).$response);
  if (!Object.keys(response).length) return fallback;

  const metadata = asRecord(response.$metadata);
  const status = response.statusCode ?? metadata.httpStatusCode ?? "unknown";
  const body = (await responseBodyText(response.body)).replace(/\s+/g, " ").trim().slice(0, 600);
  return `FilePot S3 request failed (${String(status)}): ${body || fallback}`;
}
