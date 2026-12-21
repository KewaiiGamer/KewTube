import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PatchNoteList } from "../src/components/patch-note-list";
import type { PatchNote } from "../src/lib/types";

const note: PatchNote = {
  id: "abc123",
  type: "feature",
  title: "Add API keys",
  url: "https://github.com/KewaiiGamer/KewTube/commit/abc123",
  createdAt: "2026-12-20T10:00:00Z",
  body: "• Add hashed API keys",
  screenshot: "api-keys",
};

describe("PatchNoteList", () => {
  it("groups notes by date and includes feature screenshots", () => {
    const html = renderToStaticMarkup(<PatchNoteList items={[note]} />);
    expect(html).toContain("December 20, 2026");
    expect(html).toContain("Add API keys");
    expect(html).toContain("Add hashed API keys");
    expect(html).toContain("<img");
    expect(html).toContain("UTC");
  });
});
