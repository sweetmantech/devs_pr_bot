import { config } from "@/lib/config";
import { postDigest } from "@/lib/digest";
import { createLogger } from "@/lib/logger";
import { getMergedForDate } from "@/lib/pr-tracker";
import { dateKey } from "@/lib/utils";

const logger = createLogger("cron:digest");

function isAuthorized(request: Request): boolean {
  const header = request.headers.get("authorization");
  if (!config.cronSecret) {
    // In Vercel, cron requests are signed automatically. If CRON_SECRET isn't
    // set locally we still want to fail closed.
    return false;
  }
  return header === `Bearer ${config.cronSecret}`;
}

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const today = dateKey(new Date(), config.digestTimezone);
  try {
    const merged = await getMergedForDate(today);
    await postDigest(merged, today);
    logger.info("digest sent", { date: today, count: merged.length });
    return Response.json({ ok: true, date: today, count: merged.length });
  } catch (error) {
    logger.error("digest failed", error);
    return Response.json(
      {
        ok: false,
        date: today,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
