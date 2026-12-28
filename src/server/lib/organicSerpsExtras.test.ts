// Fork (ypsum): competitor positions and map pack matches are read off the
// rank check's own page, so both providers must receive our extra inputs.
import { expect, it, vi } from "vitest";
import { pollRankSerp } from "./organic-serps";

const mocks = vi.hoisted(() => ({ dataforseo: vi.fn(), cloro: vi.fn() }));

vi.mock("./dataforseo", () => ({
  fetchRankCheckTaskResult: mocks.dataforseo,
}));
vi.mock("./cloro/metered", () => ({}));
vi.mock("./cloro/serp", () => ({
  fetchCloroRankCheckTaskResult: mocks.cloro,
}));

it.each(["dataforseo", "cloro"] as const)(
  "hands competitors and business names to %s",
  async (provider) => {
    const extras = {
      competitorDomains: ["rival.de"],
      targetNames: ["Praxis Muster"],
    };
    await pollRankSerp(
      {
        taskId: "task_1",
        keywordId: "kw_1",
        keyword: "osteopathie",
        device: "mobile",
        provider,
      },
      "example.de",
      extras,
    );
    expect(mocks[provider]).toHaveBeenCalledWith(
      expect.objectContaining({ targetDomain: "example.de", ...extras }),
    );
  },
);
