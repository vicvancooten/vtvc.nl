/** What content/profile.yaml says now, so that a change of content doesn't fail a test. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseProfile } from '../src/profile.ts';

const file = join(import.meta.dirname, '../content/profile.yaml');

export const profile = parseProfile(readFileSync(file, 'utf8'), file);
export const { name, role, employer, city, links, page: words } = profile;
export const address = `${profile.email.user}@${profile.email.domain}`;
export const spelled = `Email me: ${profile.email.user} [at] ${profile.email.domain}`;
export const title = `${name}, ${role}`;
export const portrait = `Portrait of ${name}`;
