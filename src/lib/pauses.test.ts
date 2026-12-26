import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addPauses, readWav, wordsPerMinute, writeWav, type Pcm } from './pauses.js';

const RATE = 8000;
/** Alternating tone and silence, lengths in ms */
function audio(...parts: [loud: boolean, ms: number][]): Pcm {
  const samples = parts.flatMap(([loud, ms]) => Array.from({ length: (RATE * ms) / 1000 }, (_, i) => (loud ? (i % 2 ? 9000 : -9000) : 0)));
  return { sampleRate: RATE, channels: 1, samples: Int16Array.from(samples) };
}
const ms = (pcm: Pcm) => (pcm.samples.length / pcm.channels / pcm.sampleRate) * 1000;
const RULES = { hook: 600, beat: 450, sentence: 300 };

describe('wav', () => {
  it('survives a round trip', () => {
    const pcm = audio([true, 50], [false, 50]);
    assert.deepEqual(readWav(writeWav(pcm)), pcm);
  });

  it('refuses anything that is not a WAV', () => {
    assert.throws(() => readWav(Buffer.from('not audio at all')), /not a WAV/);
  });
});

describe('addPauses', () => {
  const words = [
    { beat: 0, text: 'Stop.', startMs: 0, endMs: 1000 },
    { beat: 0, text: 'Color', startMs: 1100, endMs: 2000 },
    { beat: 1, text: 'this', startMs: 2100, endMs: 3000 },
    { beat: 2, text: 'now.', startMs: 3500, endMs: 4500 },
  ];
  const pcm = audio([true, 1000], [false, 100], [true, 900], [false, 100], [true, 900], [false, 500], [true, 1000]);

  it('fills each silence up to its rule and leaves long ones alone', () => {
    const out = addPauses(pcm, words, RULES);
    // sentence 100→300, after the hook 100→600, between beats already 500
    assert.equal(out.addedMs, 700);
    assert.equal(ms(out.pcm), ms(pcm) + 700);
    assert.deepEqual(out.words.map((w) => [w.startMs, w.endMs]), [[0, 1000], [1300, 2200], [2800, 3700], [4200, 5200]]);
  });

  it('cuts in the real silence when the transcript times are off', () => {
    // The transcript says "Color" starts right at 1000, but the audio is silent until 1100
    const sloppy = words.map((w, i) => (i === 1 ? { ...w, startMs: 1000 } : w));
    const out = addPauses(pcm, sloppy, RULES);
    assert.equal(out.words[1]!.startMs, 1300);
    // Nothing loud inside the lengthened pause
    const pause = out.pcm.samples.subarray((RATE * 1010) / 1000, (RATE * 1290) / 1000);
    assert.ok(pause.every((s) => s === 0));
  });

  it('keeps every sample of speech', () => {
    const energy = (p: Pcm) => p.samples.reduce((n, s) => n + (s !== 0 ? 1 : 0), 0);
    assert.equal(energy(addPauses(pcm, words, RULES).pcm), energy(pcm));
  });
});

describe('wordsPerMinute', () => {
  it('counts the pauses', () => {
    assert.equal(wordsPerMinute([{ startMs: 0, endMs: 500 }, { startMs: 1500, endMs: 2000 }]), 60);
  });
});
