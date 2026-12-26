import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hookOf, median, rank, toStats } from './insights.js';

const post = (id: string) => ({ id, type: 'reel' as const, hook: 'h' });

describe('insights', () => {
  it('turns watch time into seconds and leaves missing metrics out', () => {
    const stats = toStats(post('a'), { views: 78, ig_reels_avg_watch_time: 4260 });
    assert.equal(stats.watchSeconds, 4.3);
    assert.equal('skipRate' in stats, false);
  });

  it('ranks by views against the account median, then by who kept people past 3 seconds', () => {
    const ranked = rank([
      toStats(post('normal'), { views: 60, reels_skip_rate: 70 }),
      toStats(post('hit'), { views: 240 }),
      toStats(post('same views, better hook'), { views: 60, reels_skip_rate: 40 }),
    ]);
    assert.deepEqual(ranked.map((r) => [r.id, r.multiple]), [['hit', 4], ['same views, better hook', 1], ['normal', 1]]);
  });

  it('has a median for odd, even and empty lists', () => {
    assert.deepEqual([median([3, 1, 2]), median([4, 1, 2, 3]), median([])], [2, 2.5, 0]);
  });

  it('finds the hook in every template', () => {
    assert.equal(hookOf({ hook: { text: 'card' }, beats: [{ say: 'said' }] }), 'card');
    assert.equal(hookOf({ beats: [{ say: 'said' }] }), 'said');
    assert.equal(hookOf({ hook: 'old reel' }), 'old reel');
    assert.equal(hookOf({ slides: [{ headline: 'slide' }] }), 'slide');
    assert.equal(hookOf(null), '');
  });
});
