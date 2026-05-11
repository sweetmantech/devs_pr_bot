export const config = {
  reviewerUserId: process.env.SLACK_REVIEWER_USER_ID || "",
  digestChannelId: process.env.SLACK_DIGEST_CHANNEL_ID || "",
  digestTimezone: process.env.DIGEST_TZ || "America/New_York",
  cronSecret: process.env.CRON_SECRET || "",
  emojis: {
    reviewing: process.env.EMOJI_REVIEWING || "eyes",
    approved: process.env.EMOJI_APPROVED || "white_check_mark",
    mergedPikachu: process.env.EMOJI_MERGED_PIKACHU || "dancing_pikach",
    mergedParty: process.env.EMOJI_MERGED_PARTY || "partying_face",
  },
} as const;

export const MERGED_EMOJIS = [
  config.emojis.mergedPikachu,
  config.emojis.mergedParty,
] as const;

export const TRACKED_EMOJIS = [
  config.emojis.reviewing,
  config.emojis.approved,
  ...MERGED_EMOJIS,
] as const;
