import { existsSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadPosts, loadProducts, type Loaded } from '../lib/library.js';
import { findRotationIssues } from '../lib/rotation.js';
import { wordsPerMinute } from '../lib/pauses.js';
import { readStoryVoiceover } from '../lib/voiceover.js';
import { captionWords, renderSpec, type StoryReelSpec } from '../render/spec.js';
import { CONTENT_RULES, findBannedPhrases } from '../schemas/content-rules.js';
import { INSTAGRAM_LIMITS } from '../schemas/instagram-limits.js';
import { mediaFiles, type Post } from '../schemas/post.js';
import type { Product } from '../schemas/product.js';

const { values } = parseArgs({ options: { root: { type: 'string', default: '.' } } });
const root = values.root;

const errors: string[] = [];
const warnings: string[] = [];

function checkFiles(owner: string, dir: string, files: string[], allowed: readonly string[]) {
  for (const file of files) {
    if (!existsSync(join(dir, file))) errors.push(`${owner}: file not found: ${file}`);
    if (!allowed.includes(extname(file).toLowerCase())) {
      errors.push(`${owner}: ${file} must be one of ${allowed.join(', ')}`);
    }
  }
}

function checkProduct({ dir, folder, value: product }: Loaded<Product> & { value: Product }) {
  const owner = `product ${folder}`;
  if (!folder.startsWith(`${product.listingId}-`)) {
    errors.push(`${owner}: folder must start with "${product.listingId}-"`);
  }
  checkFiles(owner, dir, [...product.mockups, ...product.interior], INSTAGRAM_LIMITS.imageExtensions);
}

function checkPost(
  { dir, folder, value: post }: Loaded<Post> & { value: Post },
  listingIds: Set<string>,
  now: number,
) {
  const owner = `post ${folder}`;
  if (post.id !== folder) errors.push(`${owner}: id "${post.id}" must match its folder name`);
  if (!listingIds.has(post.listingId)) {
    errors.push(`${owner}: listing ${post.listingId} is not in assets/products`);
  }

  const files = mediaFiles(post);
  if (post.media.type === 'reel') {
    checkFiles(owner, dir, [post.media.video], INSTAGRAM_LIMITS.videoExtensions);
    checkFiles(owner, dir, files.slice(1), INSTAGRAM_LIMITS.publishImageExtensions);
  } else {
    checkFiles(owner, dir, files, INSTAGRAM_LIMITS.publishImageExtensions);
  }

  if (post.media.type === 'carousel' && post.media.files.length < CONTENT_RULES.carouselRecommendedMinSlides) {
    warnings.push(`${owner}: ${post.media.files.length} slides — aim for ${CONTENT_RULES.carouselRecommendedMinSlides} to ${CONTENT_RULES.carouselMaxSlides}`);
  }

  // Caption, hashtags, alt text and every line of text drawn on the images
  const renderPath = join(dir, 'render.json');
  const onImage = existsSync(renderPath) ? readFileSync(renderPath, 'utf8') : '';
  const banned = findBannedPhrases([post.caption, ...post.hashtags, post.altText ?? '', onImage].join('\n'));
  if (banned.length) errors.push(`${owner}: off-limits wording ${banned.join(', ')} — see brand/voice.md`);

  if (onImage) checkRender(owner, dir, onImage);

  if (Date.parse(post.scheduledAt) < now) warnings.push(`${owner}: scheduledAt is in the past, it will publish on the next run`);
  if (!post.approved) warnings.push(`${owner}: not approved, the publisher will skip it`);
}

function checkRender(owner: string, dir: string, json: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    errors.push(`${owner}: render.json is not valid JSON: ${(err as Error).message}`);
    return;
  }
  const parsed = renderSpec.safeParse(raw);
  if (!parsed.success) {
    for (const i of parsed.error.issues) errors.push(`${owner}: render.json ${i.path.join('.') || '(root)'}: ${i.message}`);
    return;
  }
  if (parsed.data.template === 'story-reel') checkStoryReel(owner, dir, parsed.data);
}

function checkStoryReel(owner: string, dir: string, spec: StoryReelSpec) {
  const says = spec.beats.map((b) => b.say);
  const [minBeats, maxBeats] = CONTENT_RULES.storyRecommendedBeats;
  const [minWords, maxWords] = CONTENT_RULES.storyRecommendedWords;
  const words = says.flatMap(captionWords).length;
  if (spec.beats.length < minBeats || spec.beats.length > maxBeats) {
    warnings.push(`${owner}: ${spec.beats.length} beats — aim for ${minBeats} to ${maxBeats}`);
  }
  if (words < minWords || words > maxWords) warnings.push(`${owner}: voiceover is ${words} words — aim for ${minWords} to ${maxWords} (about 18–24 s)`);
  checkOpening(owner, spec);
  for (const [i, say] of says.entries()) {
    const before = recentLines.get(say.toLowerCase());
    if (before) warnings.push(`${owner}: beat ${i + 1} repeats a line from ${before} word for word: "${say}"`);
  }
  if (spec.music && !existsSync(join(root, 'assets/audio', spec.music))) errors.push(`${owner}: music assets/audio/${spec.music} not found`);
  if (spec.voiced) {
    const { problem, timing } = readStoryVoiceover(dir, says);
    const pace = timing ? wordsPerMinute(timing.words) : 0;
    const [slow, fast] = CONTENT_RULES.storyPace;
    if (pace && (pace < slow || pace > fast)) warnings.push(`${owner}: voice runs at ${pace} words a minute — aim for ${slow} to ${fast} (brand/voiceover.json "samplePace")`);
    if (problem) errors.push(`${owner}: ${problem} — run npm run voiceover -- --post ${basename(dir)}, then render`);
  }
}

/** What people see and hear before they decide to swipe: 77% of views were gone in 3 s on the reels up to Dec 2026 */
function checkOpening(owner: string, { beats, hook }: StoryReelSpec) {
  if (!CONTENT_RULES.hookNiche.test(hook.text)) {
    warnings.push(`${owner}: hook "${hook.text}" could sell anything — name the coloring book, the page or the puzzle in it`);
  }
  const first = beats[0]!;
  const words = captionWords(first.say).length;
  if (words > CONTENT_RULES.hookSayMaxWords) warnings.push(`${owner}: first line is ${words} words — keep it to ${CONTENT_RULES.hookSayMaxWords}`);
  if (first.scene.kind !== 'color' && first.scene.kind !== 'reveal') {
    warnings.push(`${owner}: opens on a "${first.scene.kind}" scene — start with "color" or "reveal" so color is moving on the first frame (puzzle books: fine as is)`);
  }
}

/** Spoken lines of the last few published story reels, with the post they came from */
function publishedLines(posts: Loaded<Post>[]): Map<string, string> {
  const lines = new Map<string, string>();
  for (const { dir, folder } of posts.slice(-15)) {
    const path = join(dir, 'render.json');
    if (!existsSync(path)) continue;
    const { beats = [] } = JSON.parse(readFileSync(path, 'utf8')) as { beats?: { say: string }[] };
    for (const { say } of beats) lines.set(say.toLowerCase(), folder);
  }
  return lines;
}

function valid<T>(items: Loaded<T>[]): (Loaded<T> & { value: T })[] {
  for (const item of items) for (const e of item.errors) errors.push(`${item.folder}: ${e}`);
  return items.filter((i): i is Loaded<T> & { value: T } => i.value !== undefined);
}

const loadedProducts = loadProducts(root);
for (const p of loadedProducts.filter((p) => p.pending)) {
  warnings.push(`product ${p.folder}: new book waiting for product.json — run npm run intake, then ask Claude to "process new books"`);
}
const products = valid(loadedProducts);
const queued = valid(loadPosts(root, 'queue'));
const published = valid(loadPosts(root, 'published'));

const recentLines = publishedLines(published);

const listingIds = new Set(products.map((p) => p.value.listingId));
products.forEach(checkProduct);

// Validation is a dev-time check, not app logic, so the wall clock is fine here
const now = Date.now();
queued.forEach((p) => checkPost(p, listingIds, now));

const slots = new Map<string, string>();
for (const { folder, value } of queued) {
  const at = new Date(value.scheduledAt).toISOString();
  const clash = slots.get(at);
  if (clash) errors.push(`post ${folder}: same scheduledAt as ${clash}`);
  else slots.set(at, folder);
}

warnings.push(
  ...findRotationIssues(
    queued.map((p) => p.value),
    published.map((p) => p.value),
  ),
);

console.log(`Checked ${products.length} product(s), ${queued.length} queued post(s), ${published.length} published post(s) in ${root}`);
for (const w of warnings) console.log(`  warn   ${w}`);
for (const e of errors) console.log(`  error  ${e}`);

if (errors.length) {
  console.log(`\n✗ ${errors.length} error(s)`);
  process.exit(1);
}
console.log('\n✓ valid');
