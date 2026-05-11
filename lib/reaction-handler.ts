import { config, TRACKED_EMOJIS } from "@/lib/config";
import { createLogger } from "@/lib/logger";
import { recordReaction } from "@/lib/pr-tracker";
import { getSlackClient } from "@/lib/slack";
import { previewText } from "@/lib/utils";

const logger = createLogger("reaction-handler");

interface SlackMessageFacts {
  authorUserId: string;
  authorName?: string;
  preview: string;
  permalink?: string;
}

/**
 * Look up the author + a text preview for the message being reacted to.
 * Called only when we see this message for the first time so we don't pay
 * a Slack round-trip on every subsequent reaction.
 */
async function fetchMessageFacts(
  channelId: string,
  messageTs: string
): Promise<SlackMessageFacts | null> {
  const slack = getSlackClient();
  try {
    const history = await slack.conversations.history({
      channel: channelId,
      latest: messageTs,
      inclusive: true,
      limit: 1,
    });
    const message = history.messages?.[0];
    if (!message || !message.user) {
      logger.warn("message not found or has no user", {
        channelId,
        messageTs,
      });
      return null;
    }

    let authorName: string | undefined;
    try {
      const profile = await slack.users.info({ user: message.user });
      authorName =
        profile.user?.profile?.display_name ||
        profile.user?.profile?.real_name ||
        profile.user?.name ||
        undefined;
    } catch (err) {
      logger.warn("users.info failed", { error: String(err) });
    }

    let permalink: string | undefined;
    try {
      const link = await slack.chat.getPermalink({
        channel: channelId,
        message_ts: messageTs,
      });
      permalink = link.permalink ?? undefined;
    } catch (err) {
      logger.warn("chat.getPermalink failed", { error: String(err) });
    }

    return {
      authorUserId: message.user,
      authorName,
      preview: previewText(message.text),
      permalink,
    };
  } catch (error) {
    logger.error("fetchMessageFacts failed", error);
    return null;
  }
}

export interface ReactionEvent {
  userId: string;
  emoji: string;
  channelId: string;
  messageTs: string;
  added: boolean;
}

export async function handleReactionEvent(event: ReactionEvent): Promise<void> {
  if (event.userId !== config.reviewerUserId) {
    return;
  }
  if (!(TRACKED_EMOJIS as readonly string[]).includes(event.emoji)) {
    return;
  }

  const facts = await fetchMessageFacts(event.channelId, event.messageTs);
  if (!facts) {
    return;
  }
  // The reviewer reacting to their own posts shouldn't count — those aren't PRs.
  if (facts.authorUserId === config.reviewerUserId) {
    logger.debug("skipping reviewer's own message", {
      messageTs: event.messageTs,
    });
    return;
  }

  await recordReaction({
    channelId: event.channelId,
    messageTs: event.messageTs,
    emoji: event.emoji,
    added: event.added,
    defaults: facts,
  });

  logger.info("recorded reaction", {
    emoji: event.emoji,
    added: event.added,
    author: facts.authorUserId,
  });
}
