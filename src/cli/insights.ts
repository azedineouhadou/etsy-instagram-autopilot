import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hookOf, METRICS, median, rank, toStats, type PostStats } from '../lib/insights.js';
import { loadPosts } from '../lib/library.js';
import { InstagramApiError, InstagramClient } from '../publish/instagram.js';

/**
 * How every published post did, best first. Read-only: it never posts or changes anything.
 * The numbers also go to .cache/insights.json (git-ignored: the repo is public).
 */
if (existsSync('.env')) process.loadEnvFile('.env');
const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
if (!token) {
  console.error('✗ INSTAGRAM_ACCESS_TOKEN is empty in .env');
  process.exit(1);
}
const api = new InstagramClient({ userId: 'me', accessToken: token, apiVersion: process.env.INSTAGRAM_API_VERSION?.trim() || 'v25.0' });

const posts = loadPosts('.', 'published').flatMap((p) => (p.value?.instagram?.mediaId ? [{ dir: p.dir, post: p.value, mediaId: p.value.instagram.mediaId }] : []));
const stats: PostStats[] = [];
let failed = 0;

async function read({ dir, post, mediaId }: (typeof posts)[number]) {
  const render = join(dir, 'render.json');
  const about = { id: post.id, type: post.media.type, hook: hookOf(existsSync(render) ? JSON.parse(readFileSync(render, 'utf8')) : null) };
  try {
    stats.push(toStats(about, await api.insights(mediaId, post.media.type === 'reel' ? METRICS.reel : METRICS.other)));
  } catch (err) {
    // No permission fails the same way for every post, so say it once and stop
    if (err instanceof InstagramApiError && (err.code === 10 || err.code === 200 || err.code === 190)) {
      console.error(`✗ ${err.message}`);
      console.error('  The token needs the instagram_business_manage_insights permission: in the Meta app, add it under');
      console.error('  Instagram → API setup with Instagram business login, generate a new token and put it in .env');
      process.exit(1);
    }
    failed++;
    console.log(`  skip   ${post.id}: ${(err as Error).message}`);
  }
}
// The first one alone, so a missing permission shows up once; then a few at a time
if (posts[0]) await read(posts[0]);
for (let i = 1; i < posts.length; i += 5) await Promise.all(posts.slice(i, i + 5).map(read));

const show = (value: number | undefined, unit = '') => (value === undefined ? '-' : `${value}${unit}`);
for (const [title, group] of [
  ['REELS', stats.filter((s) => s.type === 'reel')],
  ['CAROUSELS AND IMAGES', stats.filter((s) => s.type !== 'reel')],
] as const) {
  if (!group.length) continue;
  console.log(`\n${title} · ${group.length} · median ${median(group.map((s) => s.views ?? 0))} views`);
  console.log('   vs normal   views   skip 3s   watched   shares   saves   hook');
  for (const s of rank(group)) {
    const cells = [`${s.multiple}x`.padStart(12), show(s.views).padStart(8), show(s.skipRate, '%').padStart(10), show(s.watchSeconds, 's').padStart(10), show(s.shares).padStart(9), show(s.saved).padStart(8)];
    console.log(`${cells.join('')}   ${s.hook.slice(0, 60)}  (${s.id.slice(0, 10)})`);
  }
}
mkdirSync('.cache', { recursive: true });
writeFileSync('.cache/insights.json', `${JSON.stringify(stats, null, 2)}\n`);
console.log(`\n✓ ${stats.length} post(s) read${failed ? `, ${failed} skipped` : ''} → .cache/insights.json`);
