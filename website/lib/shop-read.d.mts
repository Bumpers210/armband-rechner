export const SHOP_READ_TIMEOUT_MS: number;
export function readShopJson<T>(url: string, options?: {
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{response: Response; data: T}>;
