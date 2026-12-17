const DEFAULT_SITE_URL = "https://www.fedun.site";

export const SITE_NAME = "Fedun.Site";
export const SITE_DESCRIPTION =
  "Analyze Telegram group chat exports locally in your browser, manage Telegram sticker packs, shorten URLs, and read technical notes.";

export function getSiteUrl(): string {
  const raw =
    process.env.BASE_URL ||
    process.env.BETTER_AUTH_URL ||
    DEFAULT_SITE_URL;

  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}
