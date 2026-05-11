# Devs PR Bot

Slack bot that tracks PR review state by watching your emoji reactions and posts a daily merged-PR digest to a channel of your choice (typically `#devs`).

Built on [Chat SDK](https://chat-sdk.dev), [Vercel Cron](https://vercel.com/docs/cron-jobs), and Upstash Redis. Forked down from the [Chat SDK Community Agent](https://github.com/vercel-labs/community-agent-template) template.

## How it works

Your devs post messages in `#devs` (typically a PR link). You react with one of four emoji to drive the state machine:

| Emoji          | Default short-name   | State        |
| -------------- | -------------------- | ------------ |
| 👀             | `eyes`               | reviewing    |
| ✅             | `white_check_mark`   | approved     |
| 💃 (Pikachu)   | `dancing_pikach`     | merged       |
| 🥳             | `partying_face`      | merged       |

Only your reactions count — `SLACK_REVIEWER_USER_ID` is enforced. (Either merged emoji on its own marks the PR as merged; you don't need both.) Reactions from anyone else are ignored.

The PR "author" is the Slack user who posted the original message. Adding either of the merged emoji marks it as merged today; removing it backs the state down.

At the cron time (default `0 22 * * 1-5` — 22:00 UTC weekdays, ~5pm Eastern / 6pm with DST), the bot posts a digest to `SLACK_DIGEST_CHANNEL_ID`:

> **3 PRs merged to production today** _(2026-05-11)_
> • Alice — 2 PRs
> • Bob — 1 PR

## Setup

### 1. Slack app

Create a Slack app at https://api.slack.com/apps → "From scratch".

**OAuth Bot Token scopes:**
- `channels:history` — read message content to find PR authors
- `channels:read` — channel metadata
- `chat:write` — post the digest
- `reactions:read` — receive reaction events
- `users:read` — resolve author display names

**Event Subscriptions** (Request URL: `https://YOUR-DOMAIN/api/slack`):
- `reaction_added`
- `reaction_removed`

Install the app to your workspace and invite the bot to `#devs`. Grab the **Bot User OAuth Token** (`xoxb-…`) and the **Signing Secret** for your env.

### 2. Find IDs

- **Your user ID** — Slack → your profile → "More" → "Copy member ID" (starts with `U`)
- **Channel ID** — right-click the channel → "Copy link" → trailing `Cxxxx` segment

### 3. Storage

- **Upstash Redis** — `console.upstash.com` → create database → grab `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`. (If installing via the Vercel Marketplace, `KV_REST_API_URL` / `KV_REST_API_TOKEN` are also accepted.)
- **Chat SDK state Redis** — any Redis URL works (Upstash, Redis Cloud, local). Set as `REDIS_URL`.

### 4. Deploy

```bash
pnpm install
cp .env.example .env.local   # fill in values
pnpm dev
```

For Vercel:
```bash
vercel link
vercel env pull .env.local
vercel deploy
```

Vercel sets `CRON_SECRET` automatically in production. For local cron testing:
```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/digest
```

## Configuration

All env vars are documented in `.env.example`. Notable knobs:

| Var                    | Purpose                                                                  |
| ---------------------- | ------------------------------------------------------------------------ |
| `SLACK_REVIEWER_USER_ID` | Only reactions from this user are counted.                             |
| `SLACK_DIGEST_CHANNEL_ID` | Where the digest is posted.                                            |
| `DIGEST_TZ`            | IANA timezone used to define "today" (default `America/New_York`).      |
| `EMOJI_*`              | Override the four emoji short-names if your Slack uses different ones.  |

To change the cron schedule, edit `vercel.json` → `crons[0].schedule`. Note Vercel cron is in **UTC**.

## Architecture

```
Slack reaction_added/removed
        ↓
POST /api/slack
        ↓
chat.onReaction(TRACKED_EMOJIS)
        ↓
handleReactionEvent          ─── fetches message author + permalink (first time only)
        ↓
recordReaction               ─── updates pr:{channel}:{ts}, indexes into pr:merged:{YYYY-MM-DD}
        ─────────────────────────────────────────────────────
Vercel Cron (daily)
        ↓
GET /api/cron/digest
        ↓
getMergedForDate(today)      ─── reads ZSET pr:merged:{today}
        ↓
postDigest                   ─── formats Block Kit and posts to #devs
```

Key files:
- `lib/chat.ts` — Chat SDK instance + `onReaction` wiring
- `lib/reaction-handler.ts` — looks up message facts + delegates to the tracker
- `lib/pr-tracker.ts` — Upstash Redis state machine
- `lib/digest.ts` — builds and posts the daily digest
- `app/api/slack/route.ts` — Slack events webhook
- `app/api/cron/digest/route.ts` — daily digest cron handler
- `vercel.json` — function durations + cron schedule

## License

MIT
