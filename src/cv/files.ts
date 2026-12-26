/** Where the published CV is on the site. */
export const cvAddress = '/vic-van-cooten-cv.pdf';

/** Committing this file is what publishes the CV. See ADR 0003. */
export const publishedCv = 'content/cv.yaml';

/** A made-up CV, built while there is no published one and never deployed. */
export const sampleCv = 'src/cv/sample.yaml';

/** The address of the page that is printed to make the PDF. It is never deployed. */
export const printPage = 'cv-print';

/** Vic's unpublished CV, which git ignores. Only the dev server reads it. */
export const draftCv = 'content/cv.local.yaml';
