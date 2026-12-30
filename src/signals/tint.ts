import type { Signals } from './types.ts';

/**
 * The page takes the hue of the Record's cover at full strength: of the now playing, or else of
 * Lately. Without one it is CV green.
 */
export function tintOf({ record }: Signals) {
  const hue = record?.hue;
  return hue === undefined ? undefined : `oklch(0.5 0.4 ${hue})`;
}
