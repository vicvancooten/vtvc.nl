/** What the Connect page shows and does, in our own terms. */
import type { Music } from '../spotify/api.ts';

/** What was read right after signing in. `unknown` when Spotify didn't answer. */
export type Heard = Music | 'nothing' | 'unknown';

/** What the browser that just signed in gets to see. */
export interface Connection {
  /** When the login ends. */
  endsAt: number;
  playing: Heard;
  lately: Heard;
}

export type Result = 'connected' | 'refused' | 'failed';

export interface Finished {
  result: Result;
  /** The new session of the browser that signed in. */
  session?: string | undefined;
}

/** Where the Connect page gets its doings: `virtual:connect`, which src/signals-switch.ts fills in. */
export interface Connect {
  /** What this browser's session shows. Nothing for a stranger. */
  view(url: URL, session: string | undefined): Promise<Connection | undefined>;
  /** Where "Connect Spotify" leads, and the state the browser has to bring back from there. */
  start(url: URL): Promise<{ to: string; state?: string }>;
  /** Deals with a browser that came back. `state` is what it started with. */
  finish(url: URL, state: string | undefined): Promise<Finished>;
  /** Deletes the login and all Spotify data. Says no without the session. */
  disconnect(session: string | undefined): Promise<boolean>;
}
