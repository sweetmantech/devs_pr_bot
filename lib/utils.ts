export function cleanSlackText(text: string | null | undefined): string {
  if (!text) {
    return "";
  }
  return text
    .replace(/<@[A-Z0-9]+>/g, "")
    .replace(/@U[A-Z0-9]{8,}/g, "")
    .replace(/<#[A-Z0-9]+\|([^>]+)>/g, "#$1")
    .replace(/<#([^>|]+)>/g, "#$1")
    .replace(/<(https?:\/\/[^|>]+)\|([^>]+)>/g, "$2")
    .replace(/<(https?:\/\/[^>]+)>/g, "$1")
    .trim();
}

export function previewText(text: string | null | undefined, max = 140): string {
  const cleaned = cleanSlackText(text);
  if (cleaned.length <= max) {
    return cleaned;
  }
  return `${cleaned.slice(0, max - 1)}…`;
}

const DATE_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(timezone: string): Intl.DateTimeFormat {
  const cached = DATE_FORMATTER_CACHE.get(timezone);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  DATE_FORMATTER_CACHE.set(timezone, formatter);
  return formatter;
}

/** Returns the YYYY-MM-DD date for `instant` in the given IANA timezone. */
export function dateKey(instant: Date, timezone: string): string {
  // `en-CA` produces YYYY-MM-DD which is what we want for ZSET bucket keys.
  return getDateFormatter(timezone).format(instant);
}
