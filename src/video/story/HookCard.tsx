import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { captionWords, normalWord, type HookSpec } from '../../render/spec';
import { theme } from '../theme';
import { HOOK } from './layout';

const { colors, fonts } = theme;

/**
 * The hook, readable from the very first frame: most people decide to swipe before the sound or any
 * animation reaches them, so it never fades or types in, it only settles by a few percent.
 */
export const HookCard: React.FC<HookSpec> = ({ text, emphasis }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const settle = spring({ frame, fps, config: { damping: 9, stiffness: 160 } });
  const marked = new Set(emphasis.map(normalWord));
  // Two short sentences read best as two lines: "You own 60 markers." / "You use 4."
  const lines = text.split(/(?<=[.?!])\s+/);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = longest <= 14 ? 124 : longest <= 19 ? 94 : 88;

  return (
    <AbsoluteFill style={{ top: HOOK.top, height: HOOK.height, alignItems: 'center', justifyContent: 'center' }}>
      <div
        style={{
          maxWidth: 1000,
          boxSizing: 'border-box',
          padding: '28px 40px 34px',
          borderRadius: 36,
          background: colors.butter,
          border: `8px solid ${colors.ink}`,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          fontFamily: fonts.heading,
          fontWeight: 700,
          fontSize: size,
          lineHeight: 1.05,
          textAlign: 'center',
          textWrap: 'balance',
          color: colors.ink,
          transform: `rotate(-1.5deg) scale(${1.05 - settle * 0.05})`,
        }}
      >
        {lines.map((line, n) => (
          <div key={n}>
            {captionWords(line).map((word, i) => (
              <span key={i} style={{ color: marked.has(normalWord(word)) ? '#D93A63' : undefined }}>
                {i > 0 && ' '}
                {word}
              </span>
            ))}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
