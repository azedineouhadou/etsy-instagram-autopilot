/** What Instagram reports for a published post; a metric is missing when it has no data */
export type PostStats = {
  id: string;
  type: 'image' | 'carousel' | 'reel';
  /** The first thing seen: on-screen hook, first spoken line or headline */
  hook: string;
  views?: number;
  reach?: number;
  shares?: number;
  saved?: number;
  likes?: number;
  comments?: number;
  /** Seconds, reels only */
  watchSeconds?: number;
  /** % of views gone within 3 seconds, reels only: the hook's real grade, lower is better */
  skipRate?: number;
};

export const METRICS = {
  reel: ['views', 'reach', 'shares', 'saved', 'likes', 'comments', 'ig_reels_avg_watch_time', 'reels_skip_rate'],
  other: ['views', 'reach', 'shares', 'saved', 'likes', 'comments'],
} as const;

export function toStats(post: Pick<PostStats, 'id' | 'type' | 'hook'>, raw: Record<string, number>): PostStats {
  const { views, reach, shares, saved, likes, comments, ig_reels_avg_watch_time: watchMs, reels_skip_rate: skipRate } = raw;
  return {
    ...post,
    views,
    reach,
    shares,
    saved,
    likes,
    comments,
    // Meta's page gives no unit; other API users report milliseconds
    ...(watchMs !== undefined && { watchSeconds: Math.round(watchMs / 100) / 10 }),
    ...(skipRate !== undefined && { skipRate }),
  };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length ? (sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2) : 0;
}

/** Views against the account's own normal: 1 is an ordinary post, above 3 is worth repeating */
export function rank(stats: PostStats[]): (PostStats & { multiple: number })[] {
  const normal = median(stats.flatMap((s) => (s.views === undefined ? [] : [s.views])));
  return stats
    .map((s) => ({ ...s, multiple: normal ? Math.round(((s.views ?? 0) / normal) * 10) / 10 : 0 }))
    .sort((a, b) => b.multiple - a.multiple || (a.skipRate ?? 100) - (b.skipRate ?? 100));
}

/** The first words or headline of a post, from its render.json */
export function hookOf(render: unknown): string {
  const r = render as {
    hook?: string | { text?: string };
    beats?: { say?: string }[];
    headline?: string;
    slides?: { headline?: string }[];
  } | null;
  const card = typeof r?.hook === 'string' ? r.hook : r?.hook?.text;
  return card ?? r?.beats?.[0]?.say ?? r?.headline ?? r?.slides?.[0]?.headline ?? '';
}
