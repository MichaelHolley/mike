import type { SessionAuthContext } from "eve/context";

/**
 * Only Discord users listed in `FACTORY_DISCORD_USER_IDS` may start factory
 * runs: the comment is posted with the owner's token, so whoever calls this
 * spends the owner's identity and budget. Unset means nobody.
 */
export function assertFactoryCaller(auth: SessionAuthContext | null) {
  const allowed = (process.env.FACTORY_DISCORD_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  const userId = auth?.attributes.user_id;

  const isAllowed =
    auth?.authenticator === "discord-interaction" &&
    auth.principalType === "user" &&
    typeof userId === "string" &&
    allowed.includes(userId);

  if (!isAllowed) {
    throw new Error("Only allowlisted Discord users can start factory runs.");
  }
}

/**
 * The `/mike` comment mike-factory starts a run from. The factory reads the
 * first line as the command and every later line as instructions, so the
 * comment carries nothing else.
 */
export function buildFactoryComment(input: { instructions?: string; review?: boolean }) {
  const head = input.review ? "/mike --review" : "/mike";
  const text = input.instructions?.trim() ?? "";

  if (!text) return head;

  // The factory would read these as its own flags rather than as instructions.
  if (/^--review\b/i.test(text)) {
    throw new Error("Instructions must not start with '--review'; set `review` instead.");
  }

  const [first = "", ...rest] = text.split(/\r?\n/);

  // `/mike stop` aborts a run, so a bare "stop" goes on its own line.
  if (first.trim().toLowerCase() === "stop") return `${head}\n${text}`;

  return [`${head} ${first}`, ...rest].join("\n");
}

/** The run's page on the factory's status site, when `FACTORY_URL` is set. */
export function factoryRunUrl(repo: string, issue: number) {
  const base = process.env.FACTORY_URL?.trim().replace(/\/+$/, "");

  return base ? `${base}/runs/${repo}/${issue}` : null;
}
