import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadPosts } from '../lib/library.js';
import { msUntilNextPost } from '../publish/publish-post.js';

// GitHub starts scheduled runs hours apart, whatever the cron says. A run that starts early
// waits here for the next post instead of leaving it to a run that may come hours too late.
const { values } = parseArgs({
  options: {
    root: { type: 'string', default: '.' },
    // Below GitHub's 6-hour limit for one job, with room for the setup steps
    'max-minutes': { type: 'string', default: '330' },
    // Print the wait without waiting; --now pretends it's that moment
    'dry-run': { type: 'boolean', default: false },
    now: { type: 'string' },
  },
});

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const maxMinutes = Number(values['max-minutes']);
if (!Number.isFinite(maxMinutes) || maxMinutes < 0) fail('--max-minutes must be a number ≥ 0');
if (values.now && !values['dry-run']) fail('--now only works with --dry-run');
const now = values.now ? new Date(values.now) : new Date();
if (Number.isNaN(now.getTime())) fail(`--now "${values.now}" is not a valid date`);

const posts = loadPosts(resolve(values.root), 'queue').flatMap((p) => (p.value ? [p.value] : []));
const ms = msUntilNextPost(posts, now, maxMinutes * 60_000);

if (ms === 0) {
  console.log(`No wait: a post is already due, or none is due in the next ${maxMinutes} minutes.`);
} else {
  const until = new Date(now.getTime() + ms).toISOString();
  console.log(`${values['dry-run'] ? 'Would wait' : 'Waiting'} ${Math.ceil(ms / 60_000)} minutes, until ${until}`);
  if (!values['dry-run']) await new Promise((r) => setTimeout(r, ms));
}
