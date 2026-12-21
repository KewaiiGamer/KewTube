import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ActivityChart } from "../src/components/activity-chart";

describe("ActivityChart", () => {
  it("renders a graph and total for the selected metric", () => {
    const html = renderToStaticMarkup(
      <ActivityChart
        title="New likes"
        dataKey="likes"
        data={[{ label: "2026-12-20T10:00:00.000Z", likes: 2, comments: 0, subscribers: 0 }]}
      />,
    );

    expect(html).toContain("<svg");
    expect(html).toContain("Total: 2");
  });
});
