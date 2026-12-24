/**
 * Safely parses an API response as JSON, surfacing clear readable messages
 * when a hosting proxy returns plain-text or HTML error pages (404/500/502/504).
 */
export async function parseApiResponse<T = Record<string, unknown>>(response: Response): Promise<T> {
  const rawText = await response.text();
  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.includes('application/json') && rawText.trim()) {
    let data: unknown;
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`Invalid JSON response from server (HTTP ${response.status}).`);
    }
    if (!response.ok) {
      const msg =
        typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
          ? (data as { error: string }).error
          : `Request failed (HTTP ${response.status}).`;
      throw new Error(msg);
    }
    return data as T;
  }

  // Non-JSON response (e.g. Vercel 404 plain text or gateway timeout HTML)
  const preview = rawText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  if (!response.ok) {
    throw new Error(
      preview
        ? `API error (HTTP ${response.status}): ${preview}`
        : `API request failed with HTTP ${response.status}.`
    );
  }
  throw new Error(preview || `Unexpected non-JSON API response (HTTP ${response.status}).`);
}
