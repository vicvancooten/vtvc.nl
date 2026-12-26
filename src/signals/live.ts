import { exports } from 'cloudflare:workers';
import type { SignalsFor } from './types.ts';

/** All visitors share one store, placed near the Netherlands. */
export const sharedStore = () => exports.SignalStore.getByName('signals', { locationHint: 'weur' });

/** The last known values. */
export const signalsFor: SignalsFor = () => sharedStore().current();
