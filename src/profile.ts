import { parse } from 'yaml';
import { z } from 'zod';

const text = z.string().trim().min(1, 'is empty');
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

function parseContent<T extends z.ZodType>(schema: T, source: string, file: string): z.infer<T> {
  let data: unknown;
  try {
    data = parse(source);
  } catch (error) {
    throw new Error(`${file} is not valid YAML: ${(error as Error).message}`, { cause: error });
  }
  const result = schema.safeParse(data, { reportInput: true });
  if (result.success) return result.data;
  const problems = result.error.issues.flatMap(describe);
  throw new Error(`${file} has a mistake:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
}

function describe(issue: z.core.$ZodIssue): string[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => `"${[...issue.path, key].join('.')}" is not a known field. Is it misspelled?`);
  }
  const field = issue.path.length ? `"${issue.path.join('.')}"` : 'the file';
  if (issue.input === undefined) return [`${field} is missing`];
  return [`${field}: ${issue.message}`];
}
