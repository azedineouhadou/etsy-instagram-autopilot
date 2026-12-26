import type { TimedWord } from '../render/spec.js';

// The reel voice runs its sentences together (120–280 ms gaps measured at speed 1.0), which is what makes
// it sound rushed. Slowing the voice down sounds robotic, so real silence is added between sentences instead.

export type Pcm = { sampleRate: number; channels: number; samples: Int16Array };
/** Shortest silence wanted, in ms: after the hook line, between beats, and between sentences inside a beat */
export type PauseRules = { hook: number; beat: number; sentence: number };

const WINDOW_MS = 10;
/** Quieter than this share of the loud parts counts as silence */
const QUIET = 0.05;
const FADE_MS = 6;

/** 16-bit PCM WAV, the only kind VoiceStudio returns */
export function readWav(buffer: Buffer): Pcm {
  if (buffer.toString('latin1', 0, 4) !== 'RIFF') throw new Error('not a WAV file');
  let offset = 12;
  let format: { channels: number; sampleRate: number } | undefined;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('latin1', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      const bits = buffer.readUInt16LE(body + 14);
      if (bits !== 16) throw new Error(`expected 16-bit audio, got ${bits}-bit`);
      format = { channels: buffer.readUInt16LE(body + 2), sampleRate: buffer.readUInt32LE(body + 4) };
    }
    if (id === 'data' && format) {
      const count = Math.floor(Math.min(size, buffer.length - body) / 2);
      const samples = new Int16Array(count);
      for (let i = 0; i < count; i++) samples[i] = buffer.readInt16LE(body + i * 2);
      return { ...format, samples };
    }
    offset = body + size + (size & 1);
  }
  throw new Error('WAV file has no audio data');
}

export function writeWav({ sampleRate, channels, samples }: Pcm): Buffer {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write('WAVEfmt ', 8, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(channels, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * channels * 2, 28);
  out.writeUInt16LE(channels * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => out.writeInt16LE(s, 44 + i * 2));
  return out;
}

/** Loudness of every WINDOW_MS slice */
function levels({ sampleRate, channels, samples }: Pcm): number[] {
  const size = Math.round((sampleRate * WINDOW_MS) / 1000) * channels;
  const out: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let k = i; k < i + size; k++) sum += samples[k]! ** 2;
    out.push(Math.sqrt(sum / size));
  }
  return out;
}

/** The longest silence between two moments, or the quietest instant when the voice never stops */
function quietSpan(level: number[], threshold: number, fromMs: number, toMs: number): { startMs: number; endMs: number } {
  const from = Math.max(0, Math.floor(fromMs / WINDOW_MS));
  const to = Math.min(level.length - 1, Math.ceil(toMs / WINDOW_MS));
  let best = { start: from, end: from };
  let run = from;
  let quietest = from;
  for (let i = from; i <= to; i++) {
    if (level[i]! < level[quietest]!) quietest = i;
    if (level[i]! >= threshold) run = i + 1;
    else if (i + 1 - run > best.end - best.start) best = { start: run, end: i + 1 };
  }
  if (best.end === best.start) best = { start: quietest, end: quietest };
  return { startMs: best.start * WINDOW_MS, endMs: best.end * WINDOW_MS };
}

/**
 * Lengthens the silence at every sentence and beat boundary up to `rules`, and moves the word times to match.
 * Transcript times are rough, so the cut goes in the real silence found in the audio around each boundary.
 */
export function addPauses(pcm: Pcm, words: TimedWord[], rules: PauseRules): { pcm: Pcm; words: TimedWord[]; addedMs: number } {
  const level = levels(pcm);
  const loud = [...level].sort((a, b) => b - a)[Math.floor(level.length * 0.05)] ?? 0;
  const timed = words.map((w) => ({ ...w }));
  const cuts: { atMs: number; addMs: number }[] = [];
  let shift = 0;

  words.forEach((word, i) => {
    const next = words[i + 1];
    if (next) {
      const wanted = next.beat !== word.beat ? (word.beat === 0 ? rules.hook : rules.beat) : /[.?!]["'”’)]?$/.test(word.text) ? rules.sentence : 0;
      if (wanted) {
        // From the middle of this word to the middle of the next one
        const span = quietSpan(level, loud * QUIET, (word.startMs + word.endMs) / 2, (next.startMs + next.endMs) / 2);
        const addMs = Math.max(0, wanted - (span.endMs - span.startMs));
        const own = timed[i]!;
        own.endMs = Math.max(own.startMs, Math.min(own.endMs, span.startMs + shift));
        if (addMs) cuts.push({ atMs: (span.startMs + span.endMs) / 2, addMs });
        shift += addMs;
        timed[i + 1] = { ...next, startMs: Math.max(next.startMs, span.endMs) + shift, endMs: Math.max(next.endMs, span.endMs) + shift };
        return;
      }
      timed[i + 1] = { ...next, startMs: next.startMs + shift, endMs: next.endMs + shift };
    }
  });

  return { pcm: insertSilence(pcm, cuts), words: timed, addedMs: shift };
}

function insertSilence(pcm: Pcm, cuts: { atMs: number; addMs: number }[]): Pcm {
  const { sampleRate, channels, samples } = pcm;
  const toIndex = (ms: number) => Math.round((ms / 1000) * sampleRate) * channels;
  const fade = toIndex(FADE_MS);
  const out = new Int16Array(samples.length + cuts.reduce((n, c) => n + toIndex(c.addMs), 0));
  let read = 0;
  let write = 0;
  for (const { atMs, addMs } of cuts) {
    const at = Math.min(samples.length, toIndex(atMs));
    out.set(samples.subarray(read, at), write);
    write += at - read;
    // Short fades either side of the cut, so it never clicks
    for (let k = 1; k <= Math.min(fade, write); k++) out[write - k] = Math.round((out[write - k]! * k) / fade);
    write += toIndex(addMs);
    read = at;
    const tail = samples.subarray(read, Math.min(samples.length, read + fade));
    tail.forEach((s, k) => (out[write + k] = Math.round((s * k) / fade)));
    write += tail.length;
    read += tail.length;
  }
  out.set(samples.subarray(read), write);
  return { sampleRate, channels, samples: out };
}

/** Words per minute from the first word to the last, pauses included: what the listener feels as the pace */
export function wordsPerMinute(words: Pick<TimedWord, 'startMs' | 'endMs'>[]): number {
  if (words.length < 2) return 0;
  return Math.round(words.length / ((words.at(-1)!.endMs - words[0]!.startMs) / 60_000));
}
