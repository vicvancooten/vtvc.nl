const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', dateStyle: 'short' });

/** The day it is in the Netherlands, which also holds when the clock changes. */
export const dutchDay = (time: number) => calendar.format(time);
