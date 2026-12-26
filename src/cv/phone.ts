import { parse } from 'yaml';

// What people put between the parts of a phone number: any space or tab, any dash, and the like.
const between = String.raw`\s\p{Pd}()./`;
const digitRuns = new RegExp(String.raw`\+?\(?\+?\d(?:[${between}]{0,3}\d)+`, 'gu');
// 555-123-4567. After a closing parenthesis the separators may be left out: (555)1234567.
const threeThreeFour = /\d{3}(?:\)[\s\p{Pd}./]?\d{3}[\s\p{Pd}./]?|[\s\p{Pd}./]\d{3}[\s\p{Pd}./])\d{4}/u;

function looksLikePhoneNumber(run: string): boolean {
  const digits = run.replace(/\D/g, '').length;
  return (
    (/^\(?\+/.test(run) && digits >= 8) || // +31 …
    (/^\(?0/.test(run) && digits >= 9) || // 06 …, 030 …, 0031 …
    /\d{10}/.test(run) ||
    threeThreeFour.test(run)
  );
}

const holdsPhoneNumber = (text: string) => (text.match(digitRuns) ?? []).some(looksLikePhoneNumber);

/**
 * Throws when the file holds what looks like a phone number, also in a comment. The error says where,
 * never what: build logs of a public repo are public.
 */
export function refusePhoneNumbers(source: string, file: string): void {
  const line = source.split('\n').findIndex(holdsPhoneNumber) + 1;
  // A number broken over two lines of a long text only shows once YAML has joined them.
  if (!line && !valuesOf(source).some(holdsPhoneNumber)) return;
  const where = line ? ` on line ${line}` : '';
  throw new Error(`${file} holds what looks like a phone number${where}. Remove it: this file is public.`);
}

function valuesOf(source: string): string[] {
  const strings: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === 'string') strings.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  try {
    collect(parse(source));
  } catch {
    // The reader of the file reports YAML that can't be read.
  }
  return strings;
}
