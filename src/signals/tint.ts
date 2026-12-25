import type { Signals } from './types.ts';

/** The page takes the cover's hue while music plays, at full strength. Otherwise it is CV green. */
export function tintOf({ record }: Signals) {
  const hue = record?.state === 'now-playing' ? record.hue : undefined;
  return hue === undefined ? undefined : `oklch(0.5 0.4 ${hue})`;
}
