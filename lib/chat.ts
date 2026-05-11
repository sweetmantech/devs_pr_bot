import { createSlackAdapter } from "@chat-adapter/slack";
import { createRedisState } from "@chat-adapter/state-redis";
import { Chat } from "chat";
import { TRACKED_EMOJIS } from "@/lib/config";
import { createLogger } from "@/lib/logger";
import { handleReactionEvent } from "@/lib/reaction-handler";

const logger = createLogger("chat");

export const chat = new Chat({
  userName: "pr-tracker",
  adapters: { slack: createSlackAdapter() },
  state: createRedisState(),
  logger: "info",
});

/**
 * Chat SDK normalises Slack `reaction_added` / `reaction_removed` events.
 * The exact event shape is checked against `node_modules/chat/dist/index.d.ts`
 * — adjust the field mapping below if the SDK names differ on your installed version.
 */
function normaliseReactionEvent(raw: unknown): {
  userId: string;
  emoji: string;
  channelId: string;
  messageTs: string;
  added: boolean;
} | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  // biome-ignore lint/suspicious/noExplicitAny: defensive parsing across SDK versions
  const e = raw as any;

  const userId: string | undefined = e.userId ?? e.user?.id ?? e.user;
  const emoji: string | undefined = e.emoji ?? e.reaction ?? e.name;
  const added: boolean =
    e.action === "removed" || e.removed === true ? false : true;

  // Message coordinates may live under different shapes depending on the adapter.
  const channelId: string | undefined =
    e.channelId ??
    e.channel?.id ??
    e.channel ??
    e.item?.channel ??
    e.message?.channelId;
  const messageTs: string | undefined =
    e.messageTs ??
    e.message?.ts ??
    e.item?.ts ??
    e.threadId?.split(":").pop();

  if (!(userId && emoji && channelId && messageTs)) {
    return null;
  }
  return { userId, emoji, channelId, messageTs, added };
}

chat.onReaction(TRACKED_EMOJIS as unknown as string[], async (event) => {
  const normalised = normaliseReactionEvent(event);
  if (!normalised) {
    logger.warn("could not parse reaction event", {
      keys: Object.keys((event ?? {}) as object),
    });
    return;
  }
  try {
    await handleReactionEvent(normalised);
  } catch (error) {
    logger.error("handleReactionEvent failed", error);
  }
});
