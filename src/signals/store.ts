/**
 * Holds the last known values of all Signals and checks their sources on a timer, so that a first
 * response never waits for one. All visitors share those checks. It gives out only what a browser
 * may see.
 */
import { DurableObject } from 'cloudflare:workers';
import { Lately } from '../spotify/lately.ts';
import { SpotifyLogin } from '../spotify/login.ts';
import { NowPlaying } from '../spotify/now-playing.ts';
import { readBirdPage, type Birds } from './bird-page.ts';
import { dutchDay } from './dutch-day.ts';
import { SlowDown, Timetable } from './timetable.ts';
import type { BirdSignal, RecordSignal, Signals } from './types.ts';

const minute = 60_000;
const hour = 60 * minute;
/** The longest an open page waits for a check, after which it gets what is known. */
const patience = 3_000;

export class SignalStore extends DurableObject {
  /** Vic's login to Spotify, which stays in here: src/spotify/login.ts. */
  readonly #spotify = new SpotifyLogin(this.ctx.storage.kv, this.env);

  /** The track Vic is playing: src/spotify/now-playing.ts. */
  readonly #nowPlaying = new NowPlaying(this.ctx.storage.kv, this.#spotify);

  /** The album that is Lately: src/spotify/lately.ts. */
  readonly #lately = new Lately(this.ctx.storage.kv, this.#spotify);

  /** Every source, with its own pace. */
  readonly #timetable = new Timetable(this.ctx.storage, {
    birds: { whileOpen: 2 * minute, otherwise: hour, check: () => this.#checkBirds() },
    // One source for all that is asked of Spotify, so that a wait it asks for holds for all of it.
    spotify: { whileOpen: 15_000, otherwise: hour, check: () => this.#checkSpotify() },
  });

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    // The very first visit starts the timer.
    void ctx.blockConcurrencyWhile(() => this.#timetable.start());
  }

  /**
   * The Signals as they are now. The expiry rules follow the clock, so they need no check. Asking
   * also means that a page is open, so the next checks may come sooner.
   *
   * The first response takes what is known and waits for nothing. An open page asks with `upToDate`:
   * a check that is due is then made first, so that it isn't always one answer behind.
   */
  async current({ upToDate = false } = {}): Promise<Signals> {
    await this.#timetable.visit();
    if (upToDate) await Promise.race([this.#timetable.catchUp(), scheduler.wait(patience)]);
    const bird = this.#bird(Date.now());
    const track = this.#nowPlaying.shown();
    const album = track ? undefined : this.#lately.shown();
    const record: RecordSignal | undefined = track
      ? { state: 'now-playing', ...track }
      : album && { state: 'lately', ...album };
    return { ...(bird && { bird }), ...(record && { record }) };
  }

  /** Begins a sign-in to Spotify, which returns to `redirectUri`. */
  startLogin(redirectUri: string) {
    return this.#spotify.start(redirectUri);
  }

  finishLogin(state: string, code: string | null, redirectUri: string) {
    // A wait that Spotify asks for holds for signing in and for the checks alike.
    return this.#spotify.finish(state, code, redirectUri, {
      asked: this.#timetable.asksToWait('spotify'),
      slowedDown: (asked) => this.#timetable.slowDown('spotify', asked),
    });
  }

  /** What the browser with this session sees on the Connect page. */
  connection(session: string | undefined) {
    return this.#spotify.view(session);
  }

  disconnect(session: string | undefined) {
    return this.#spotify.disconnect(session);
  }

  override async alarm() {
    await this.#timetable.run();
    this.#spotify.tidy();
    this.#nowPlaying.tidy();
    this.#lately.tidy();
  }

  async #checkSpotify() {
    // Now playing first, so that nothing that goes wrong with Lately counts against it.
    try {
      await this.#nowPlaying.check();
    } catch (error) {
      // A wait holds for all of Spotify. Any other failure doesn't keep Lately from being asked.
      if (error instanceof SlowDown) throw error;
      console.warn('The check of now playing failed.', error);
    }
    await this.#lately.check();
  }

  async #checkBirds() {
    // When this fails, what is known stays until it expires.
    const { last, species } = await readBirdPage();
    const kept = last ?? this.#birds()?.last;
    this.ctx.storage.kv.put<Birds>('birds', { ...(kept && { last: kept }), species });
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
