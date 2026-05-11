import { Redis } from "@upstash/redis";
import { config, MERGED_EMOJIS } from "@/lib/config";
import { createLogger } from "@/lib/logger";
import type { PRState, TrackedPR } from "@/lib/types";
import { dateKey } from "@/lib/utils";

const logger = createLogger("pr-tracker");

const PR_KEY_PREFIX = "pr:";
const MERGED_INDEX_PREFIX = "pr:merged:";
const TTL_60_DAYS = 60 * 60 * 24 * 60;

let redis: Redis | null = null;

function getRedis(): Redis {
  if (redis) {
    return redis;
  }
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!(url && token)) {
    throw new Error(
      "Upstash Redis credentials missing — set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN"
    );
  }
  redis = new Redis({ url, token });
  return redis;
}

function prKey(channelId: string, messageTs: string): string {
  return `${PR_KEY_PREFIX}${channelId}:${messageTs}`;
}

function mergedIndexKey(yyyymmdd: string): string {
  return `${MERGED_INDEX_PREFIX}${yyyymmdd}`;
}

function parsePR(raw: string | TrackedPR | null): TrackedPR | null {
  if (!raw) {
    return null;
  }
  return typeof raw === "string" ? (JSON.parse(raw) as TrackedPR) : raw;
}

function computeState(reactions: string[]): PRState {
  if (reactions.some((e) => (MERGED_EMOJIS as readonly string[]).includes(e))) {
    return "merged";
  }
  if (reactions.includes(config.emojis.approved)) {
    return "approved";
  }
  return "reviewing";
}

export async function getTrackedPR(
  channelId: string,
  messageTs: string
): Promise<TrackedPR | null> {
  try {
    const raw = await getRedis().get<string>(prKey(channelId, messageTs));
    return parsePR(raw);
  } catch (error) {
    logger.error("getTrackedPR failed", error);
    return null;
  }
}

export interface RecordReactionInput {
  channelId: string;
  messageTs: string;
  emoji: string;
  added: boolean;
  /** Author info — only used when we're seeing this message for the first time. */
  defaults: {
    authorUserId: string;
    authorName?: string;
    preview: string;
    permalink?: string;
  };
}

export async function recordReaction(
  input: RecordReactionInput
): Promise<TrackedPR | null> {
  const { channelId, messageTs, emoji, added, defaults } = input;
  const client = getRedis();
  const key = prKey(channelId, messageTs);
  const now = Date.now();

  const existing = parsePR(await client.get<string>(key));

  if (!existing && !added) {
    // Removing a reaction we never tracked — nothing to do.
    return null;
  }

  const currentReactions = new Set(existing?.reactions ?? []);
  if (added) {
    currentReactions.add(emoji);
  } else {
    currentReactions.delete(emoji);
  }
  const reactions = Array.from(currentReactions);

  if (reactions.length === 0 && !existing) {
    return null;
  }

  const wasMerged = existing?.state === "merged";
  const state = computeState(reactions);
  const updated: TrackedPR = {
    channelId,
    messageTs,
    authorUserId: existing?.authorUserId ?? defaults.authorUserId,
    authorName: existing?.authorName ?? defaults.authorName,
    permalink: existing?.permalink ?? defaults.permalink,
    preview: existing?.preview ?? defaults.preview,
    firstSeenAt: existing?.firstSeenAt ?? now,
    reactions,
    state,
    lastUpdatedAt: now,
    mergedAt: state === "merged" ? (existing?.mergedAt ?? now) : undefined,
  };

  await client.set(key, JSON.stringify(updated), { ex: TTL_60_DAYS });

  // Maintain the daily merged index.
  const indexKey = mergedIndexKey(
    dateKey(new Date(updated.mergedAt ?? now), config.digestTimezone)
  );
  const member = `${channelId}:${messageTs}`;

  if (state === "merged" && !wasMerged) {
    await client.zadd(indexKey, {
      score: updated.mergedAt ?? now,
      member,
    });
    await client.expire(indexKey, TTL_60_DAYS);
  } else if (state !== "merged" && wasMerged) {
    // Reviewer undid the merged emoji — remove from the index.
    await client.zrem(indexKey, member);
  }

  return updated;
}

export async function getMergedForDate(
  yyyymmdd: string
): Promise<TrackedPR[]> {
  const client = getRedis();
  const members = await client.zrange<string[]>(
    mergedIndexKey(yyyymmdd),
    0,
    -1
  );
  if (members.length === 0) {
    return [];
  }
  const keys = members.map((m) => {
    const [channelId, messageTs] = m.split(":");
    return prKey(channelId, messageTs);
  });
  const rows = await Promise.all(keys.map((k) => client.get<string>(k)));
  return rows
    .map((r) => parsePR(r))
    .filter((pr): pr is TrackedPR => pr !== null && pr.state === "merged");
}
