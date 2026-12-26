/**
 * What content/profile.yaml says now, as the page writes it. The site's tests run next to the Worker,
 * without a file system. Not a test by itself.
 */
import { parse } from 'yaml';
import type { Profile } from '../../src/profile.ts';
import source from '../../content/profile.yaml?raw';

export const profile = parse(source) as Profile;

/** A value as it stands in the HTML. */
export const inHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&#34;')
    .replaceAll("'", '&#39;');
