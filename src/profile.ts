import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { parseContent, text } from './yaml-content.ts';

const link = z.url({ protocol: /^https$/, error: 'must be a full https:// address' });
const emailHalf = text.regex(/^[^@\s]+$/, 'must be one half of the address, without the @');

const profileSchema = z.strictObject({
  name: text,
  role: text,
  employer: text,
  city: text,
  email: z.strictObject({ user: emailHalf, domain: emailHalf }),
  links: z.strictObject({ linkedin: link, github: link }),
  page: z.strictObject({
    intro: z.array(text).min(1, 'needs at least one paragraph'),
    skills: text,
    description: text,
  }),
});

export type Profile = z.infer<typeof profileSchema>;

/** Reads the text of a profile file. Throws an error that names the file and every wrong field. */
export function parseProfile(source: string, file: string): Profile {
  return parseContent(profileSchema, source, file);
}

/** Reads and checks the site's own profile file, under the root of the project. */
export async function readProfile(root: string): Promise<Profile> {
  const file = 'content/profile.yaml';
  return parseProfile(await readFile(join(root, file), 'utf8'), file);
}
