/**
 * Small JSON fetcher for client components (SWR and one-off reads).
 * Route handlers return `{ error }` with a non-2xx status on failure.
 */
export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } })
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // Non-JSON error body — keep the status-based message.
    }
    throw new Error(message)
  }
  return (await res.json()) as T
}
