import { parse } from 'yaml';
import { z } from 'zod';

export const text = z.string().trim().min(1, 'is empty');

/** Reads the text of a content file. Throws an error that names the file and every wrong field. */
export function parseContent<T extends z.ZodType>(schema: T, source: string, file: string): z.infer<T> {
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
