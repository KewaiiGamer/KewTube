import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Comments } from "../src/components/comments";
import type { CommentData } from "../src/components/view-models";

function comment(deletedAt?: Date): CommentData {
  return {
    id: "comment1",
    parentId: null,
    authorName: "Example user",
    authorProfileImageUrl: null,
    authorChannelId: null,
    text: "Saved comment",
    likeCount: null,
    replyCount: null,
    publishedAt: null,
    deletedAt,
  };
}

describe("deleted comments", () => {
  it("shows a ghost label for comments deleted on YouTube", () => {
    const html = renderToStaticMarkup(<Comments comments={[comment(new Date())]} isLive={false} />);
    expect(html).toContain("Deleted on YouTube");
    expect(html).toContain("This comment was deleted on YouTube.");
  });

  it("does not show the deleted label for active comments", () => {
    const html = renderToStaticMarkup(<Comments comments={[comment()]} isLive={false} />);
    expect(html).not.toContain("Deleted on YouTube");
  });
});
