import type { TerminalSearchCost } from "@/server/billing/searchCharges";
import { MAX_ORGANIC_DEPTH } from "@/shared/rank-tracking";
import { isSupportedLocationCode } from "@/shared/keyword-locations";
import type {
  RankCheckResult,
  SerpLiveItem,
} from "@/server/lib/dataforseo/serp";
import { readSerpExtras } from "@/server/lib/serpExtras";

/** A terminal receipt includes a cost only when the provider bills at completion. */
type RankCheckCost = TerminalSearchCost | { costUsd?: never };

export type RankCheckTaskOutcome =
  | { status: "pending" }
  | (RankCheckCost & {
      status: "failed";
      message: string;
      upstreamFailure: boolean;
    })
  | (RankCheckCost & { status: "completed"; result: RankCheckResult });

export function supportsCloroSerp(locationCode?: number, depth?: number) {
  return (
    (locationCode === undefined || isSupportedLocationCode(locationCode)) &&
    (depth === undefined || depth <= MAX_ORGANIC_DEPTH)
  );
}

export function clampSerpDepth(depth: number): number {
  return Math.min(MAX_ORGANIC_DEPTH, Math.max(10, depth));
}

function findOrganicMatch(items: SerpLiveItem[], targetDomain: string) {
  const target = targetDomain.toLowerCase();
  const item = items.find((candidate) => {
    if (candidate.type !== "organic") return false;
    const domain = candidate.domain?.toLowerCase();
    if (domain == null) return false;
    return domain === target || domain.endsWith(`.${target}`);
  });
  return item ? { item, url: item.url ?? null } : undefined;
}

function organicPosition(match: { item: SerpLiveItem } | undefined) {
  return match
    ? (match.item.rank_group ?? match.item.rank_absolute ?? null)
    : null;
}

export function buildRankCheckResult(
  input: {
    keywordId: string;
    keyword: string;
    targetDomain: string;
    /** Fork (ypsum): read competitors and the map pack off the same page. */
    competitorDomains?: readonly string[];
    targetNames?: readonly string[];
  },
  items: SerpLiveItem[],
): RankCheckResult {
  const organicMatch = findOrganicMatch(items, input.targetDomain);
  const competitors = (input.competitorDomains ?? []).map((domain) => {
    const match = findOrganicMatch(items, domain);
    return {
      domain,
      position: organicPosition(match),
      url: match?.url ?? null,
    };
  });

  return {
    ...(competitors.length > 0 ? { competitors } : {}),
    keywordId: input.keywordId,
    keyword: input.keyword,
    // rank_group = position among organic results only (what users count as
    // "my ranking"). rank_absolute would also count SERP features (local
    // pack, PAA, AI overviews) and reads as worse than what users see.
    position: organicPosition(organicMatch),
    url: organicMatch?.url ?? null,
    serpFeatures: [...new Set(items.map((item) => item.type).filter(Boolean))],
    serpExtras: readSerpExtras(items, input),
  };
}
