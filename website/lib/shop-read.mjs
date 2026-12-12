// Only public, non-mutating reads use this deadline. Never retry a checkout or
// cart mutation after a timeout: its server-side outcome could be unknown.
export const SHOP_READ_TIMEOUT_MS = 8000;

export async function readShopJson(url, { signal, timeoutMs = SHOP_READ_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  let rejectAbort;
  const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
  const cancel = (reason) => { controller.abort(reason); rejectAbort(reason); };
  const onAbort = () => cancel(signal.reason ?? new DOMException("Aborted", "AbortError"));
  const timer = setTimeout(() => cancel(new DOMException("Shop read timed out", "TimeoutError")), timeoutMs);
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    if (signal?.aborted) onAbort();
    const request = async () => {
      controller.signal.throwIfAborted();
      const response = await fetchImpl(url, { method: "GET", credentials: "include", cache: "no-store", signal: controller.signal });
      const data = await response.json();
      return { response, data };
    };
    // Include body parsing in the deadline, not just receipt of HTTP headers.
    return await Promise.race([cancelled, request()]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
