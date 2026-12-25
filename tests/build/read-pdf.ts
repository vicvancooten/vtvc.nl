import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** What another program gets out of a PDF: its title, and per page the size, text and links. */
export async function readPdf(path: string) {
  const task = getDocument({ data: new Uint8Array(await readFile(path)), verbosity: 0 });
  try {
    const document = await task.promise;
    const { info } = await document.getMetadata();
    const pages = [];
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const { items } = await page.getTextContent();
      const parts = items.flatMap((item) => ('str' in item ? [item] : []));
      const annotations = await page.getAnnotations();
      pages.push({
        /** In millimetres. */
        size: page.view.slice(2).map((points) => Math.round((points / 72) * 25.4)),
        text: parts.map((part) => part.str + (part.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' '),
        links: annotations.flatMap((annotation) => (annotation.url ? [annotation.url as string] : [])),
        /** The size in points of the letters of the first text that holds this. */
        sizeOf: (words: string) => Math.round(parts.find((part) => part.str.includes(words))!.height * 10) / 10,
      });
    }
    return { title: (info as { Title?: string }).Title, pages };
  } finally {
    await task.destroy();
  }
}
