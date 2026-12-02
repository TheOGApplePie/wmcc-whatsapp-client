import { fetchLatestWaWebVersion, type WAVersion } from "@whiskeysockets/baileys";

type VersionResult = { version: WAVersion; isLatest: boolean; error?: unknown };

/** Cache successful lookups and retain the last known good value on failure. */
export function createWaVersionResolver(options: {
  fetchVersion?: (options: RequestInit) => Promise<VersionResult>;
  timeoutMs?: number;
  ttlMs?: number;
  retryMs?: number;
  now?: () => number;
} = {}) {
  const fetchVersion = options.fetchVersion ?? fetchLatestWaWebVersion;
  const now = options.now ?? Date.now;
  let cached: WAVersion | undefined;
  let nextLookup = 0;
  let inFlight: Promise<WAVersion | undefined> | undefined;
  return function resolveVersion(): Promise<WAVersion | undefined> {
    if (inFlight) return inFlight;
    if (now() < nextLookup) return Promise.resolve(cached);
    inFlight = (async () => {
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("WhatsApp Web version lookup timed out"));
          }, options.timeoutMs ?? 5_000);
        });
        const result = await Promise.race([
          fetchVersion({ signal: controller.signal }),
          timeout,
        ]);
        if (!result.isLatest || !Array.isArray(result.version) ||
            result.version.length !== 3 ||
            !result.version.every((n) => Number.isSafeInteger(n) && n > 0))
          throw new Error("WhatsApp Web version unavailable or invalid");
        cached = [...result.version] as WAVersion;
        console.info(JSON.stringify({ event: "whatsapp.version_resolved", version: cached }));
        nextLookup = now() + (options.ttlMs ?? 6 * 60 * 60_000);
      } catch {
        nextLookup = now() + (options.retryMs ?? 60_000);
        console.warn(JSON.stringify({ event: "whatsapp.version_lookup_failed", fallback: cached ? "cached" : "bundled" }));
      } finally {
        clearTimeout(timer);
      }
      return cached;
    })().finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
