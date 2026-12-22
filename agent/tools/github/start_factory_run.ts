import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { getOwner } from "#lib/github/owner.js";
import { isNotFound } from "#lib/github/errors.js";
import { createOctokit } from "#lib/github/octokit.js";
import { normalizeRepo } from "#lib/github/normalize-repo.js";
import {
  assertFactoryCaller,
  buildFactoryComment,
  factoryRunUrl,
} from "#lib/github/factory.js";

export default defineTool({
  description:
    `Start a mike-factory run on an open GitHub issue in one of ` +
    `${getOwner()}'s repositories. The factory implements the issue and ` +
    `opens a pull request. The issue must already exist; create it first ` +
    `with github-create_issue if needed.`,
  inputSchema: z.object({
    repo: z
      .string()
      .min(1)
      .max(100)
      .describe(
        `Repository to start the factory run in — name only, e.g. 'mike'. ` +
          `The owner is always '${getOwner()}'; if prefixed, it must match.`,
      ),
    number: z
      .number()
      .int()
      .positive()
      .describe("Number of the issue the factory run implements, e.g. 18."),
    instructions: z
      .string()
      .max(1000)
      .optional()
      .describe(
        "Extra instructions for the run, passed to the factory verbatim. " +
          "Only set what the user actually asked for.",
      ),
    review: z
      .boolean()
      .optional()
      .describe(
        "Have a second agent review the change before the PR opens. Only " +
          "set when the user asks for a review.",
      ),
  }),
  outputSchema: z.object({
    repo: z.string(),
    number: z.number(),
    title: z.string(),
    runUrl: z.string().nullable(),
  }),
  // Discord shows only this prompt, not the tool input, so it must name
  // everything the approver is agreeing to. Its first 2000 characters are all
  // that is posted, which the `.max()` limits on the input keep it under.
  approval: {
    request: always(),
    prompt: ({ input }) =>
      [
        `Start a mike-factory run on ${input.repo}#${input.number}?`,
        `Review: ${input.review ? "yes" : "no"}`,
        input.instructions?.trim() ? `Instructions: ${input.instructions.trim()}` : null,
      ]
        .filter((line) => line !== null)
        .join("\n"),
  },
  async execute({ repo, number, instructions, review }, ctx) {
    assertFactoryCaller(ctx.session.auth.current);

    const octokit = createOctokit();
    const owner = getOwner();
    const repoName = normalizeRepo(repo);
    const body = buildFactoryComment({ instructions, review });

    let issue;
    try {
      ({ data: issue } = await octokit.rest.issues.get({
        owner,
        repo: repoName,
        issue_number: number,
      }));
    } catch (error) {
      if (!isNotFound(error)) throw error;

      throw new Error(
        `Issue #${number} in "${owner}/${repoName}" does not exist, or the ` +
          `token cannot access it.`,
        { cause: error },
      );
    }

    // A `/mike` comment on a PR is review feedback, not a new run.
    if (issue.pull_request) {
      throw new Error(`#${number} in "${owner}/${repoName}" is a pull request, not an issue.`);
    }

    if (issue.state !== "open") {
      throw new Error(`Issue #${number} in "${owner}/${repoName}" is closed; reopen it first.`);
    }

    // The factory implements whatever the issue says, and it only checks who
    // sends `/mike`, not who wrote the issue. Public repos let anyone file one.
    const trusted =
      issue.user?.login.toLowerCase() === owner.toLowerCase() ||
      ["OWNER", "MEMBER", "COLLABORATOR"].includes(issue.author_association ?? "");

    if (!trusted) {
      throw new Error(
        `Issue #${number} in "${owner}/${repoName}" was opened by ` +
          `${issue.user?.login ?? "an unknown user"}, who is not the owner or a ` +
          `collaborator, so the factory won't run on it.`,
      );
    }

    await octokit.rest.issues.createComment({
      owner,
      repo: repoName,
      issue_number: number,
      body,
    });

    return {
      repo: repoName,
      number,
      title: issue.title,
      runUrl: factoryRunUrl(repoName, number),
    };
  },
  toModelOutput(output) {
    const started = `Started a factory run on #${output.number} ${output.title} in ${output.repo}.`;

    return {
      type: "text",
      value: output.runUrl ? `${started}\nRun page: ${output.runUrl}` : started,
    };
  },
});
