import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assignColors, coloringOrder, findRegions, intoSteps, type Region } from './colorize.js';

/** '#' is ink, '.' is paper */
function page(...rows: string[]) {
  const grey = Uint8Array.from(rows.join(''), (c) => (c === '#' ? 0 : 255));
  return findRegions(grey, rows[0]!.length, rows.length);
}
const region = (id: number, x: number, y: number, area = 10): Region => ({ id, area, x, y, left: x, top: y, right: x, bottom: y });

describe('findRegions', () => {
  it('finds shapes closed off by lines and leaves the background out', () => {
    const { regions } = page('.........', '.###.###.', '.#.#.#.#.', '.###.###.', '.........');
    assert.deepEqual(regions.map((r) => [r.x, r.y, r.area]), [[2, 2, 1], [6, 2, 1]]);
  });

  it('treats a shape with a gap in its outline as background', () => {
    assert.equal(page('.....', '.###.', '.#...', '.###.', '.....').regions.length, 0);
  });
});

describe('assignColors', () => {
  it('gives neighbours different colors', () => {
    const colors = assignColors([region(1, 0, 0, 30), region(2, 5, 0, 20), region(3, 10, 0, 10)], 2);
    assert.notEqual(colors.get(1), colors.get(2));
    assert.notEqual(colors.get(2), colors.get(3));
  });

  it('works with a single color', () => {
    assert.deepEqual([...assignColors([region(1, 0, 0), region(2, 5, 0)], 1).values()], [0, 0]);
  });
});

describe('coloring steps', () => {
  it('starts in the middle and moves to the closest shape left', () => {
    const order = coloringOrder([region(1, 0, 50), region(2, 100, 50), region(3, 55, 50), region(4, 80, 50)], 100, 100);
    assert.deepEqual(order.map((r) => r.id), [3, 4, 2, 1]);
  });

  it('splits the page into steps of similar area without losing a shape', () => {
    const order = Array.from({ length: 10 }, (_, i) => region(i, i, 0));
    const steps = intoSteps(order, 5);
    assert.deepEqual(steps.map((s) => s.length), [2, 2, 2, 2, 2]);
    assert.equal(intoSteps(order.slice(0, 3), 5).flat().length, 3);
  });
});
