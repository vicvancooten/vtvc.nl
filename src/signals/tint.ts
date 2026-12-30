import type { Signals } from './types.ts';

/** How strongly the page is tinted with that hue, when not fully. */
export function strengthOf({ record }: Signals) {
  return record?.hue == null ? undefined : record.strength;
}

/** The colour that a hue gives the page: grey for null, and nothing for a hue that isn't known. */
function tintFrom(hue: number | null | undefined) {
  if (hue === undefined) return undefined;
  return hue === null ? 'oklch(0.5 0 0)' : `oklch(0.5 0.4 ${hue})`;
}

/**
 * The page takes the hue of the Record's cover at full strength: of the now playing, or else of
 * Lately. A cover without a clear colour makes it grey. Without a cover that was read it is CV green.
 */
export const tintOf = ({ record }: Signals) => tintFrom(record?.hue);

/** The same for the artist's picture, which the page takes on while the cover is flipped. */
export const artistTintOf = ({ record }: Signals) => tintFrom(record?.artistHue);

export function artistStrengthOf({ record }: Signals) {
  return record?.artistHue == null ? undefined : record.artistStrength;
}
