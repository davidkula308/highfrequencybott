export const APK_PATH = "/downloads/hf-chess-bot.apk";
export const APK_FILENAME = "hf-chess-bot.apk";
export const ONLINE_APP_URL = "https://highfrequencybott.lovable.app/";

/** Fetch the latest package from this deployment, never a browser-cached copy. */
export async function fetchLatestApk(origin: string, fetcher: typeof fetch = fetch) {
  const url = new URL(APK_PATH, origin);
  url.searchParams.set("update", String(Date.now()));
  const response = await fetcher(url.href, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error("APK unavailable. Please try again when you’re online.");
  const bytes = await response.arrayBuffer();
  const signature = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
  if (signature[0] !== 0x50 || signature[1] !== 0x4b || signature[2] !== 0x03 || signature[3] !== 0x04) {
    throw new Error("The update link did not return an Android APK. Please try again later.");
  }
  return new Blob([bytes], { type: "application/vnd.android.package-archive" });
}

export function onlineUpdateUrl() {
  const url = new URL(ONLINE_APP_URL);
  url.searchParams.set("update", String(Date.now()));
  return url.href;
}