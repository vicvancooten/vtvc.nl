/**
 * Decides when each source is checked. They share the Durable Object's one alarm, and each has its
 * own pace: a slow one, and a faster one while a page is open. Nobody keeps track of the pages. An
 * open one asks for the Signals all the time, and each time it may bring the next check forward.
 * Once the asking stops, the slow pace is what is left.
 */
export interface Source {
  /** The least time from one check to the next while a page is open, in milliseconds. */
  whileOpen: number;
  /** The time from one check to the next without one. */
  otherwise: number;
  /** Asks the source and keeps the answer. Throws when that fails, with SlowDown when asked to. */
  check(): Promise<void>;
}

/** No source is believed for longer, so that a wild answer can't silence it for good. */
const longestWait = 24 * 60 * 60_000;

/** A source that asks us to stay away for a while. */
export class SlowDown extends Error {
  /** In milliseconds. Left out when the source doesn't say. */
  readonly wait: number | undefined;

  constructor(status: number, wait: number | undefined) {
    super(`The source answered ${status} and asks us to slow down`);
    this.wait = wait;
  }
}

/** Throws SlowDown when a source's answer asks for it: too many requests, or busy until later. */
export function heedSlowDown(response: Response) {
  const after = response.headers.get('Retry-After') ?? '';
  // Seconds or a date. Anything else says nothing.
  const time = /^\d{1,9}$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
  const wait = Number.isNaN(time) ? undefined : Math.min(time, longestWait);
  if (response.status === 429 || (response.status === 503 && wait !== undefined)) {
    throw new SlowDown(response.status, wait);
  }
}

/** What is planned for one source. It is stored, so that it holds when the Durable Object rests. */
interface Plan {
  /** When it is checked next. */
  next: number;
  /** The soonest a visitor can bring that forward to. */
  soonest: number;
}

export class Timetable<Name extends string> {
  readonly #storage: DurableObjectStorage;
  readonly #byName: Record<Name, Source>;
  readonly #sources: [name: Name, source: Source][];
  /** The checks that have started and not yet ended. */
  readonly #underway = new Map<Name, Promise<void>>();

  constructor(storage: DurableObjectStorage, sources: Record<Name, Source>) {
    this.#storage = storage;
    this.#byName = sources;
    this.#sources = Object.entries(sources) as [Name, Source][];
  }

  /** Starts the alarm, if it isn't running. From then on, each check plans the next one. */
  async start() {
    if ((await this.#storage.getAlarm()) === null) await this.#setAlarm();
  }

  /** Someone is there: each source is checked as soon as its faster pace allows. */
  async visit() {
    let sooner = false;
    for (const [name] of this.#sources) {
      const plan = this.#plan(name);
      if (plan && plan.next <= plan.soonest) continue;
      const soonest = plan?.soonest ?? 0;
      this.#keep(name, { next: soonest, soonest });
      sooner = true;
    }
    if (sooner) await this.#setAlarm();
  }

  /** Checks the sources that are due, when the alarm goes off. */
  async run() {
    const now = Date.now();
    const due = this.#due(now);
    for (const [name, { whileOpen, otherwise }] of due) {
      this.#keep(name, { next: now + otherwise, soonest: now + whileOpen });
    }
    // Before any check, so that whatever goes wrong there, there is a next time.
    const planned = this.#setAlarm();
    // Noted before anything is waited for, so that whoever asks meanwhile finds them.
    for (const [name, source] of due) {
      const check = planned.then(() => this.#check(name, source)).finally(() => this.#underway.delete(name));
      this.#underway.set(name, check);
    }
    await planned;
    await Promise.all(this.#underway.values());
  }

  /** Done once nothing is waiting to be checked: what is due now, and what is under way. */
  async catchUp() {
    if (this.#due(Date.now()).length) await this.run();
    else await Promise.all(this.#underway.values());
  }

  /**
   * Leaves a source alone for as long as it asks, or else for as long as without a page. Also for a
   * request to slow down that was heard outside its check. A longer wait that is running stays.
   */
  async slowDown(name: Name, { wait }: SlowDown) {
    const { whileOpen, otherwise } = this.#byName[name];
    const now = Date.now();
    const soonest = Math.max(this.#plan(name)?.soonest ?? 0, now + Math.max(whileOpen, wait ?? otherwise));
    this.#keep(name, { next: Math.max(now + otherwise, soonest), soonest });
    this.#storage.kv.put<number>(`quiet:${name}`, soonest);
    await this.#setAlarm();
  }

  /** Whether a wait that the source asked for is still running, for whoever asks outside a check. */
  asksToWait(name: Name) {
    return Date.now() < (this.#storage.kv.get<number>(`quiet:${name}`) ?? 0);
  }

  #due(now: number) {
    return this.#sources.filter(([name]) => (this.#plan(name)?.next ?? 0) <= now);
  }

  async #check(name: Name, { check }: Source) {
    try {
      await check();
    } catch (error) {
      console.warn(`The check of ${name} failed.`, error);
      if (error instanceof SlowDown) await this.slowDown(name, error);
    }
  }

  #plan(name: string) {
    return this.#storage.kv.get<Plan>(`plan:${name}`);
  }

  #keep(name: string, plan: Plan) {
    this.#storage.kv.put<Plan>(`plan:${name}`, plan);
  }

  /** For whichever source is first. */
  async #setAlarm() {
    const first = Math.min(...this.#sources.map(([name]) => this.#plan(name)?.next ?? 0));
    await this.#storage.setAlarm(Math.max(first, Date.now()));
  }
}
