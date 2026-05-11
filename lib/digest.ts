import { config } from "@/lib/config";
import { createLogger } from "@/lib/logger";
import { getSlackClient } from "@/lib/slack";
import type { TrackedPR } from "@/lib/types";

const logger = createLogger("digest");

interface AuthorTally {
  authorUserId: string;
  authorName: string;
  count: number;
  prs: TrackedPR[];
}

function summarise(prs: TrackedPR[]): AuthorTally[] {
  const byAuthor = new Map<string, AuthorTally>();
  for (const pr of prs) {
    const existing = byAuthor.get(pr.authorUserId);
    const displayName = pr.authorName || `<@${pr.authorUserId}>`;
    if (existing) {
      existing.count += 1;
      existing.prs.push(pr);
    } else {
      byAuthor.set(pr.authorUserId, {
        authorUserId: pr.authorUserId,
        authorName: displayName,
        count: 1,
        prs: [pr],
      });
    }
  }
  return Array.from(byAuthor.values()).sort((a, b) => b.count - a.count);
}

interface DigestBlock {
  type: string;
  text?: { type: string; text: string };
}

function buildBlocks(prs: TrackedPR[], dateLabel: string): DigestBlock[] {
  if (prs.length === 0) {
    return [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*No PRs merged today (${dateLabel}).* Quiet day.`,
        },
      },
    ];
  }

  const tallies = summarise(prs);
  const total = prs.length;
  const headline =
    total === 1
      ? "*1 PR merged to production today*"
      : `*${total} PRs merged to production today*`;

  const lines = tallies.map((t) => {
    const noun = t.count === 1 ? "PR" : "PRs";
    return `• ${t.authorName} — ${t.count} ${noun}`;
  });

  const blocks: DigestBlock[] = [
    {
      type: "section",
      text: { type: "mrkdwn", text: `${headline} _(${dateLabel})_` },
    },
    {
      type: "section",
      text: { type: "mrkdwn", text: lines.join("\n") },
    },
  ];

  const permalinks = prs
    .filter((p) => p.permalink)
    .slice(0, 10)
    .map((p, i) => `<${p.permalink}|PR ${i + 1}>`);
  if (permalinks.length > 0) {
    blocks.push({
      type: "context",
      // @ts-expect-error - context blocks use elements; Slack accepts text via mrkdwn here in our minimal shape
      elements: [{ type: "mrkdwn", text: permalinks.join(" · ") }],
    } as DigestBlock);
  }

  return blocks;
}

export async function postDigest(
  prs: TrackedPR[],
  dateLabel: string
): Promise<void> {
  if (!config.digestChannelId) {
    throw new Error("SLACK_DIGEST_CHANNEL_ID is not configured");
  }

  const slack = getSlackClient();
  const blocks = buildBlocks(prs, dateLabel);
  const fallback =
    prs.length === 0
      ? `No PRs merged today (${dateLabel}).`
      : `${prs.length} PRs merged today (${dateLabel}).`;

  await slack.chat.postMessage({
    channel: config.digestChannelId,
    text: fallback,
    // biome-ignore lint/suspicious/noExplicitAny: Slack Block Kit shape
    blocks: blocks as any,
  });

  logger.info("posted digest", { count: prs.length, dateLabel });
}
