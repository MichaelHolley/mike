import { z } from "zod";

const MAX_TITLE_LENGTH = 72;

export const issueTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(
    MAX_TITLE_LENGTH,
    `Issue titles must be ${MAX_TITLE_LENGTH} characters or fewer — move detail into the body.`,
  )
  .describe(
    `Short, specific summary of the issue, ideally under 50 characters and ` +
      `never over ${MAX_TITLE_LENGTH}. Name the affected thing and the ` +
      `problem or change, e.g. 'Login fails with expired session token' or ` +
      `'Add CSV export to reports page'. Sentence case, no trailing period, ` +
      `no type prefixes like 'Bug:' or 'Feature:', no issue numbers, ` +
      `repo name or emoji. Steps, causes and context belong in the body.`,
  );
