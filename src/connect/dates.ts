/** The dates of a login, as the days they are in the Netherlands. */
import { dutchDay } from '../signals/dutch-day.ts';

const day = 24 * 60 * 60_000;

/** The reminder comes this long before the login ends. */
// Counted in days of the calendar: a day on which the clock changes is not 24 hours long.
export const reminderDay = (endsAt: number) =>
  new Date(Date.parse(dutchDay(endsAt)) - 30 * day).toISOString().slice(0, 10);

const written = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** A day such as `2030-06-14`, written out: 14 June 2030. */
export const writtenDay = (date: string) => written.format(new Date(date));

export const dayAfter = (date: string) => new Date(Date.parse(date) + day).toISOString().slice(0, 10);
