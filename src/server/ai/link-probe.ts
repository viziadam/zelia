/**
 * "Do the links of the text work?" (SPEC-GROWTH ch. 5): a HEAD request to the shop's own pages. Only own-domain
 * URLs are ever probed (the quality gate drops every other host first), so this is no way to reach other servers.
 */
export type LinkProbe = (url: string) => Promise<boolean>;

export function createLinkProbe(fetchImpl: typeof fetch = fetch, timeoutMs = 5000): LinkProbe {
  return async (url) => {
    try {
      const res = await fetchImpl(url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      return res.status < 400;
    } catch {
      return false;
    }
  };
}

export const probeOwnLink: LinkProbe = createLinkProbe();
