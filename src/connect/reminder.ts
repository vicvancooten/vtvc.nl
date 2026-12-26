/** The calendar reminder: a file that any calendar takes in (RFC 5545). */
import { dutchDay } from '../signals/dutch-day.ts';
import { dayAfter, reminderDay, writtenDay } from './dates.ts';

export function reminder(endsAt: number, page: string) {
  const date = reminderDay(endsAt);
  const basic = (value: string) => value.replaceAll('-', '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//vtvc.nl//Connect Spotify//EN',
    'BEGIN:VEVENT',
    `UID:spotify-login-${basic(dutchDay(endsAt))}@vtvc.nl`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    // A whole day, so it has no time of its own.
    `DTSTART;VALUE=DATE:${basic(date)}`,
    `DTEND;VALUE=DATE:${basic(dayAfter(date))}`,
    'SUMMARY:Sign in to Spotify again for vtvc.nl',
    `DESCRIPTION:The login ends on ${writtenDay(dutchDay(endsAt))}. Sign in again at ${page}`,
    `URL:${page}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Sign in to Spotify again for vtvc.nl',
    // At 9 in the morning of that day.
    'TRIGGER:PT9H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  // A long line goes on in the next one, which starts with a space.
  return lines.map((line) => line.match(/.{1,74}/g)!.join('\r\n ') + '\r\n').join('');
}
