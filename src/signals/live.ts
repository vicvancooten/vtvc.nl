import { exports } from 'cloudflare:workers';
import type { SignalsFor } from './types.ts';

/** The last known values. All visitors share one store, placed near the Netherlands. */
export const signalsFor: SignalsFor = () =>
  exports.SignalStore.getByName('signals', { locationHint: 'weur' }).current();
