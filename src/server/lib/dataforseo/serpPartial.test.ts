import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/lib/runtime-env", () => ({
  getOptionalEnvValue: vi.fn(async () => undefined),
  getRequiredEnvValue: vi.fn(async () => "test-api-key"),
}));

import { fetchRankCheckTaskResult } from "@/server/lib/dataforseo/serp";

// DataForSEO 40106 "Task completed with partial results": some deep SERP pages
// were missing after its own retries. The pages that came back are real, so a
// rank check keeps them instead of discarding the keyword.
describe("rank check partial results", () => {
  const expected = {
    keywordId: "kw-1",
    keyword: "alpha",
    position: 7,
    url: "https://www.example.com/page",
    serpFeatures: ["organic"],
    serpExtras: { localPackPosition: null, aiOverview: null },
  };

  it("reads a queued task with partial results as completed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          status_code: 20000,
          tasks: [
            {
              id: "task-p",
              status_code: 40106,
              status_message:
                "Task completed with partial results. Some pages could not be retrieved after several retry attempts. You have not been charged for the pages that were not returned.",
              cost: 0.001,
              path: ["v3", "serp", "google", "organic", "task_get", "advanced"],
              result: [
                {
                  items: [
                    {
                      type: "organic",
                      rank_group: 7,
                      rank_absolute: 9,
                      domain: "www.example.com",
                      url: "https://www.example.com/page",
                    },
                  ],
                },
              ],
            },
          ],
        }),
      ),
    );

    await expect(
      fetchRankCheckTaskResult({
        taskId: "task-p",
        keywordId: "kw-1",
        keyword: "alpha",
        targetDomain: "example.com",
      }),
    ).resolves.toEqual({ status: "completed", result: expected });
  });
});
