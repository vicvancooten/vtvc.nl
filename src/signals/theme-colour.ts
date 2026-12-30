/**
 * The page's background colour for the browser's own bars, which can't read it from the style sheet.
 * The numbers are those of --background in src/styles/theme.css; a browser test holds the two
 * together.
 */
import type { Signals } from './types.ts';

/** The hue of CV green, the --tint that the style sheet starts with. */
const green = 166;

/** For the cover's colour, or with `of` set to the artist, for the colour of the artist's picture. */
export function themeColours({ record }: Signals, of: 'cover' | 'artist' = 'cover') {
  const found = of === 'artist' ? record?.artistHue : record?.hue;
  const strong = of === 'artist' ? record?.artistStrength : record?.strength;
  // Null is a cover without a clear colour, which leaves no chroma.
  const grey = found === null;
  const hue = found ?? (grey ? 0 : green);
  const strength = grey ? 0 : (strong ?? 1);
  const at = (lightness: number, chroma: number) => `oklch(${lightness} ${+(chroma * strength).toFixed(4)} ${hue})`;
  return { light: at(0.92, 0.04), dark: at(0.19, 0.045) };
}
