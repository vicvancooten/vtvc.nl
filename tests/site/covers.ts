/**
 * Made-up album covers, drawn here and turned into JPEG the size of Spotify's smallest before the
 * site tests start, which read them with `inject('covers')`. Not a test by itself.
 */
import sharp from 'sharp';
import type { TestProject } from 'vitest/node';

const all = (fill: string) => `<path fill="${fill}" d="M0 0h64v64H0z"/>`;
const shade = (id: string, ...stops: string[]) =>
  `<linearGradient id="${id}" x2="1" y2="1">${stops
    .map((colour, index) => `<stop offset="${index / (stops.length - 1)}" stop-color="${colour}"/>`)
    .join('')}</linearGradient>${all(`url(#${id})`)}`;

const drawings = {
  red: `${all('#d3202a')}<circle cx="32" cy="32" r="14" fill="#fff"/>`,
  // A night, with one red light.
  redLight: `${all('#0b1210')}<circle cx="34" cy="28" r="7" fill="#e31b12"/>`,
  mutedBlue: `${all('#5b7a99')}<path fill="#d9dde0" d="M8 44h48v8H8z"/>`,
  orange: `${all('#e8731a')}<circle cx="44" cy="20" r="10" fill="#222"/>`,
  blackAndWhite: `${shade('grey', '#111', '#888', '#eee')}<circle cx="24" cy="40" r="14" fill="#fff"/>`,
  // Paper with lettering in dark brown ink.
  cream: `${shade('paper', '#fdf6e3', '#f2e2b6', '#e8d5a3')}<path fill="#3a3128" d="M10 14h44v5H10zM16 26h32v3H16z"/>`,
  // An old photo: the shades that the usual sepia filter gives, and a darker figure in it.
  sepia: `${shade('toned', '#514838', '#ad9a78', '#e6cd9f')}<circle cx="32" cy="30" r="13" fill="#704214"/><path fill="#a67b5b" d="M16 64q16-36 32 0z"/>`,
  blueOnCream: `${all('#f2e2b6')}<path fill="#1f6fb2" d="M12 12h24v24H12z"/>`,
};

export type Covers = Record<keyof typeof drawings, string>;

declare module 'vitest' {
  interface ProvidedContext {
    /** Each one a JPEG in base64. */
    covers: Covers;
  }
}

export default async function setup(project: TestProject) {
  const jpegs = await Promise.all(
    Object.entries(drawings).map(async ([name, drawing]) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">${drawing}</svg>`;
      return [name, (await sharp(Buffer.from(svg)).jpeg().toBuffer()).toString('base64')];
    }),
  );
  project.provide('covers', Object.fromEntries(jpegs) as Covers);
}
