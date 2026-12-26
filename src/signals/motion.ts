/** What the scripts that move things share. */

export const lively = 'cubic-bezier(0.15, 0.8, 0.25, 1)';

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
