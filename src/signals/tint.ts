import type { Signals } from './types.ts';

/** How strongly the page is tinted with that hue, when not fully. */
export function strengthOf({ record }: Signals) {
  return record?.hue == null ? undefined : record.strength;
}

/**
 * The page takes the hue of the Record's cover at full strength: of the now playing, or else of
 * Lately. A cover without a clear colour makes it grey. Without a cover that was read it is CV green.
 */
export function tintOf({ record }: Signals) {
  const hue = record?.hue;
  if (hue === undefined) return undefined;
  return hue === null ? 'oklch(0.5 0 0)' : `oklch(0.5 0.4 ${hue})`;
}
