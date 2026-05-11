export type PRState = "reviewing" | "approved" | "merged";

export interface TrackedPR {
  channelId: string;
  messageTs: string;
  authorUserId: string;
  authorName?: string;
  permalink?: string;
  preview: string;
  state: PRState;
  reactions: string[];
  firstSeenAt: number;
  lastUpdatedAt: number;
  mergedAt?: number;
}
