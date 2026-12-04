import { FetchError, safeFetch } from "@/lib/tools/fetch";

export type FetchedPage = { url: string; html: string; headers: Record<string, string> };

export class PageFetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Fetch the public page a visitor asked us to audit, through the SSRF-safe fetcher. */
export async function fetchPageForAudit(rawUrl: string): Promise<FetchedPage> {
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  } catch {
    throw new PageFetchError("That doesn’t look like a website address.", 400);
  }
  try {
    const res = await safeFetch(parsed.toString(), { timeoutMs: 12_000 });
    if (res.status >= 400) {
      throw new PageFetchError(`The site answered with an error (HTTP ${res.status}).`, 422);
    }
    if (!res.text.trim()) throw new PageFetchError("The site returned an empty page.", 422);
    return { url: res.url, html: res.text, headers: res.headers };
  } catch (err) {
    if (err instanceof PageFetchError) throw err;
    if (err instanceof FetchError) {
      throw new PageFetchError("We couldn’t reach that address. Check it and try again.", 422);
    }
    throw new PageFetchError("We couldn’t read that site. Try again in a moment.", 502);
  }
}
