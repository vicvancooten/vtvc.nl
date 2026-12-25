import type { Signals } from './types.ts';

/** How long one beat lasts while music plays. An unknown tempo counts as 100 BPM. */
export function beatOf({ record }: Signals) {
  return record?.state === 'now-playing' ? `${60 / (record.tempo || 100)}s` : undefined;
}
