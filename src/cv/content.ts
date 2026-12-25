import { z } from 'zod';
import { parseContent, text } from '../yaml-content.ts';
import { refusePhoneNumbers } from './phone.ts';

// YAML reads a bare year as a number.
const date = z.preprocess((value) => (typeof value === 'number' ? String(value) : value), text);
const list = <T extends z.ZodType>(item: T) => z.array(item).min(1, 'needs at least one entry');

const cvSchema = z.strictObject({
  summary: text,
  skills: z.strictObject({ leading: text, product: text, engineering: text, technologies: text }),
  experience: list(
    z.strictObject({
      role: text,
      employer: text,
      from: date,
      /** "now" marks the current role. */
      to: date,
      bullets: z.array(text).default([]),
    }),
  ),
  education: list(z.strictObject({ title: text, school: text, from: date, to: date })),
  languages: list(text),
});

export type Cv = z.infer<typeof cvSchema>;

/**
 * Reads the text of a CV file. Throws an error that names the file and what is wrong. Only a private
 * `*.local.yaml` file may hold a phone number.
 */
export function parseCv(source: string, file: string): Cv {
  if (!file.endsWith('.local.yaml')) refusePhoneNumbers(source, file);
  return parseContent(cvSchema, source, file);
}
