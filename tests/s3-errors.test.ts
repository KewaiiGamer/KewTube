import { describe, expect, it } from "vitest";

import { describeS3Error } from "../src/lib/s3-errors";

describe("describeS3Error", () => {
  it("includes the HTTP status and raw HTML response", async () => {
    const error = Object.assign(new Error("Deserialization error"), {
      $response: { statusCode: 403, body: "<html><hr></body></html>" },
    });
    const message = await describeS3Error(error);
    expect(message).toContain("403");
    expect(message).toContain("<hr>");
  });

  it("falls back to the original error when no response is available", async () => {
    await expect(describeS3Error(new Error("network failure"))).resolves.toBe("network failure");
  });
});
