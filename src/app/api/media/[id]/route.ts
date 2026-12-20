import { Readable } from "node:stream";

import type { GetObjectCommandOutput } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { withMemberAccess } from "../../../../lib/api";
import { getMediaObject } from "../../../../lib/media";

type RouteContext = { params: Promise<{ id: string }> };
type MediaBody = NonNullable<GetObjectCommandOutput["Body"]>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function s3ErrorResponse(error: unknown): NextResponse {
  const record = typeof error === "object" && error !== null
    ? error as Record<string, unknown>
    : {};
  const metadata = typeof record.$metadata === "object" && record.$metadata !== null
    ? record.$metadata as Record<string, unknown>
    : {};
  const httpStatus = typeof metadata.httpStatusCode === "number"
    ? metadata.httpStatusCode
    : undefined;
  const name = typeof record.name === "string" ? record.name : "";
  const status = name === "NoSuchKey" || httpStatus === 404
    ? 404
    : name === "InvalidRange" || httpStatus === 416
      ? 416
      : 500;
  return NextResponse.json({ error: errorMessage(error) }, { status });
}

/** Convert SDK Node/browser streams into a web stream accepted by Response. */
function mediaStream(body: MediaBody): ReadableStream {
  const candidate = body as MediaBody & { transformToWebStream?: () => ReadableStream };
  if (typeof candidate.transformToWebStream === "function") {
    return candidate.transformToWebStream();
  }
  if (typeof ReadableStream !== "undefined" && body instanceof ReadableStream) {
    return body;
  }
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    return body.stream();
  }
  if (body instanceof Uint8Array) {
    return new Blob([body as unknown as BlobPart]).stream();
  }
  if (typeof body === "string") {
    return new Blob([body]).stream();
  }
  return Readable.toWeb(body as Readable) as unknown as ReadableStream;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const { id } = await context.params;
    if (!id.trim()) {
      return NextResponse.json({ error: "A YouTube video ID is required" }, { status: 400 });
    }

    const range = request.headers.get("range");
    let object: GetObjectCommandOutput | null;
    try {
      object = await getMediaObject(id, range);
    } catch (error) {
      return s3ErrorResponse(error);
    }
    if (!object?.Body) {
      return NextResponse.json({ error: "Media not found" }, { status: 404 });
    }

    const headers = new Headers({
      "Content-Type": object.ContentType ?? "application/octet-stream",
      "Accept-Ranges": object.AcceptRanges ?? "bytes",
      "X-Content-Type-Options": "nosniff",
    });
    if (object.ContentLength !== undefined) {
      headers.set("Content-Length", String(object.ContentLength));
    }
    if (object.ContentRange) headers.set("Content-Range", object.ContentRange);
    if (object.ContentDisposition) {
      headers.set("Content-Disposition", object.ContentDisposition);
    }
    if (object.ContentEncoding) headers.set("Content-Encoding", object.ContentEncoding);
    if (object.ETag) headers.set("ETag", object.ETag);
    if (object.LastModified) headers.set("Last-Modified", object.LastModified.toUTCString());
    if (object.CacheControl) headers.set("Cache-Control", object.CacheControl);

    return new Response(mediaStream(object.Body), {
      // S3 returns ContentRange for a successful partial response. The range
      // fallback also supports S3-compatible implementations with sparse metadata.
      status: object.ContentRange || range ? 206 : 200,
      headers,
    });
  });
}
