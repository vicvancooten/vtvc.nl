/**
 * Holds the last known values of all Signals and checks their sources on a timer, so that a visitor
 * never waits for one. It gives out only what a browser may see.
 */
import { DurableObject } from 'cloudflare:workers';
import { SpotifyLogin } from '../spotify/login.ts';
import { dutchDay, readBirdPage, type Birds } from './bird-page.ts';
import type { BirdSignal, Signals } from './types.ts';

const hour = 60 * 60_000;

export class SignalStore extends DurableObject {
  /** Vic's login to Spotify, which stays in here: src/spotify/login.ts. */
  readonly #spotify = new SpotifyLogin(this.ctx.storage.kv, this.env);

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    // The very first visit starts the timer. From then on, each check plans the next one.
    void ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now());
    });
  }

  /** The Signals as they are now. The expiry rules follow the clock, so they need no check. */
  current(): Signals {
    const bird = this.#bird(Date.now());
    return { ...(bird && { bird }) };
  }

  /** Begins a sign-in to Spotify, which returns to `redirectUri`. */
  startLogin(redirectUri: string) {
    return this.#spotify.start(redirectUri);
  }

  finishLogin(state: string, code: string | null, redirectUri: string) {
    return this.#spotify.finish(state, code, redirectUri);
  }

  /** What the browser with this session sees on the Connect page. */
  connection(session: string | undefined) {
    return this.#spotify.view(session);
  }

  disconnect(session: string | undefined) {
    return this.#spotify.disconnect(session);
  }

  override async alarm() {
    // First of all, so that whatever goes wrong below, there is a next time.
    await this.ctx.storage.setAlarm(Date.now() + hour);
    this.#spotify.tidy();
    try {
      const { last, species } = await readBirdPage();
      const kept = last ?? this.#birds()?.last;
      this.ctx.storage.kv.put<Birds>('birds', { ...(kept && { last: kept }), species });
    } catch (error) {
      // What is known stays until it expires.
      console.warn('The bird page could not be read.', error);
    }
  }

  #birds() {
    return this.ctx.storage.kv.get<Birds>('birds');
  }

  #bird(now: number): BirdSignal | undefined {
    const birds = this.#birds();
    if (!birds?.last || now - birds.last.heardAt >= 24 * hour) return undefined;
    const { count, day } = birds.species;
    return { name: birds.last.name, speciesToday: day === dutchDay(now) ? count : 0 };
  }
}
