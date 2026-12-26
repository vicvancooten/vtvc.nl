/**
 * The page's background colour for the browser's own bars, which can't read it from the style sheet.
 * The numbers are those of --background in src/styles/theme.css; a browser test holds the two
 * together.
 */
import type { Signals } from './types.ts';

/** The hue of CV green, the --tint that the style sheet starts with. */
const green = 166;

export function themeColours({ record }: Signals) {
  const hue = (record?.state === 'now-playing' ? record.hue : undefined) ?? green;
  return { light: `oklch(0.92 0.04 ${hue})`, dark: `oklch(0.19 0.045 ${hue})` };
}
