import sharp from 'sharp';

// Colors a line-art page in: finds the shapes its lines close off, gives each a color from the palette,
// and splits them into steps so the template can show the page being colored a bit at a time.

export type Region = { id: number; area: number; x: number; y: number; left: number; top: number; right: number; bottom: number };
export type LabelMap = { width: number; height: number; labels: Int32Array; regions: Region[] };
/** One step: a transparent overlay the size of the page, and the box its shapes fill (fractions of the page) */
export type ColorStep = { png: Buffer; box: { x: number; y: number; w: number; h: number } };

const MAX_SIDE = 1000;
/** Lighter than this is paper, darker is ink */
const PAPER = 165;
/** Specks between lines (share of the page) stay white */
const MIN_AREA = 0.0002;
export const COLOR_STEPS = 12;

/** Groups touching paper pixels into shapes. Whatever reaches the page's edge is background and stays white. */
export function findRegions(grey: Uint8Array, width: number, height: number): LabelMap {
  const labels = new Int32Array(width * height).fill(-1);
  const stack = new Int32Array(width * height);
  const regions: Region[] = [];
  let next = 0;

  for (let seed = 0; seed < labels.length; seed++) {
    if (labels[seed] !== -1 || grey[seed]! < PAPER) continue;
    const id = next++;
    let size = 0;
    let [area, sumX, sumY, left, top, right, bottom] = [0, 0, 0, width, height, 0, 0];
    stack[size++] = seed;
    labels[seed] = id;
    while (size) {
      const at = stack[--size]!;
      const x = at % width;
      const y = (at - x) / width;
      area++;
      sumX += x;
      sumY += y;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const visit = (to: number) => {
        if (labels[to] === -1 && grey[to]! >= PAPER) {
          labels[to] = id;
          stack[size++] = to;
        }
      };
      if (x > 0) visit(at - 1);
      if (x < width - 1) visit(at + 1);
      if (y > 0) visit(at - width);
      if (y < height - 1) visit(at + width);
    }
    const touchesEdge = left === 0 || top === 0 || right === width - 1 || bottom === height - 1;
    if (!touchesEdge && area >= MIN_AREA * width * height) {
      regions.push({ id, area, x: sumX / area, y: sumY / area, left, top, right, bottom });
    }
  }
  return { width, height, labels, regions };
}

/** Color per region: big shapes first, each taking the color its nearest colored neighbours use least */
export function assignColors(regions: Region[], colors: number): Map<number, number> {
  const chosen = new Map<number, number>();
  const done: Region[] = [];
  for (const region of [...regions].sort((a, b) => b.area - a.area)) {
    const near = [...done].sort((a, b) => distance(a, region) - distance(b, region)).slice(0, Math.max(1, colors - 1));
    const used = Array.from({ length: colors }, (_, c) => near.filter((n) => chosen.get(n.id) === c).length);
    // Ties go round the palette, so every color shows up
    const order = Array.from({ length: colors }, (_, k) => (done.length + k) % colors);
    chosen.set(region.id, order.reduce((best, c) => (used[c]! < used[best]! ? c : best)));
    done.push(region);
  }
  return chosen;
}

const distance = (a: Region, b: Region) => Math.hypot(a.x - b.x, a.y - b.y);

/** The order a hand would work in: start near the middle, then always the closest shape left */
export function coloringOrder(regions: Region[], width: number, height: number): Region[] {
  const left = [...regions];
  const order: Region[] = [];
  let hand = { x: width / 2, y: height / 2 };
  while (left.length) {
    let nearest = 0;
    left.forEach((r, i) => {
      if (Math.hypot(r.x - hand.x, r.y - hand.y) < Math.hypot(left[nearest]!.x - hand.x, left[nearest]!.y - hand.y)) nearest = i;
    });
    const [picked] = left.splice(nearest, 1);
    order.push(picked!);
    hand = picked!;
  }
  return order;
}

/** Splits the order into steps covering about the same area each */
export function intoSteps(order: Region[], count: number): Region[][] {
  const total = order.reduce((n, r) => n + r.area, 0);
  const steps: Region[][] = Array.from({ length: Math.min(count, order.length) }, () => []);
  let covered = 0;
  for (const region of order) {
    steps[Math.min(steps.length - 1, Math.floor((covered / total) * steps.length))]!.push(region);
    covered += region.area;
  }
  return steps.filter((s) => s.length);
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export async function colorizePage(file: string, palette: string[]): Promise<ColorStep[]> {
  const { data, info } = await sharp(file)
    .flatten({ background: '#fff' })
    .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const grey = channels === 1 ? new Uint8Array(data) : Uint8Array.from({ length: width * height }, (_, i) => data[i * channels]!);

  const { labels, regions } = findRegions(grey, width, height);
  if (regions.length < 3) throw new Error(`only ${regions.length} closed shape(s) to color: pick a page with closed outlines`);
  const colors = assignColors(regions, palette.length);
  const paint = palette.map(rgb);

  return Promise.all(
    intoSteps(coloringOrder(regions, width, height), COLOR_STEPS).map(async (step) => {
      const mine = new Map(step.map((r) => [r.id, paint[colors.get(r.id)!]!]));
      const pixels = Buffer.alloc(width * height * 4);
      const left = Math.min(...step.map((r) => r.left));
      const right = Math.max(...step.map((r) => r.right));
      const top = Math.min(...step.map((r) => r.top));
      const bottom = Math.max(...step.map((r) => r.bottom));
      for (let y = Math.max(0, top - 2); y <= Math.min(height - 1, bottom + 2); y++) {
        for (let x = Math.max(0, left - 2); x <= Math.min(width - 1, right + 2); x++) {
          const color = colorAt(labels, mine, width, height, x, y);
          if (!color) continue;
          const at = (y * width + x) * 4;
          // Faint diagonal streaks, like marker strokes
          const streak = (x + y) % 18 < 3 ? 225 : 250;
          pixels[at] = color[0];
          pixels[at + 1] = color[1];
          pixels[at + 2] = color[2];
          pixels[at + 3] = streak;
        }
      }
      const png = await sharp(pixels, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
      return { png, box: { x: left / width, y: top / height, w: (right - left + 1) / width, h: (bottom - top + 1) / height } };
    }),
  );
}

/** A shape's color, spread 2 px under the lines around it so no white fringe shows */
function colorAt(labels: Int32Array, mine: Map<number, [number, number, number]>, width: number, height: number, x: number, y: number) {
  const own = labels[y * width + x]!;
  if (own !== -1) return mine.get(own);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]] as const) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const color = mine.get(labels[ny * width + nx]!);
    if (color) return color;
  }
  return undefined;
}
