import { exports } from 'cloudflare:workers';
import type { SignalsFor } from './types.ts';

/** All visitors share one store, placed near the Netherlands. */
export const sharedStore = () => exports.SignalStore.getByName('signals', { locationHint: 'weur' });

/** The last known values, or for an open page the newest. */
export const signalsFor: SignalsFor = (_, options) => sharedStore().current(options);
