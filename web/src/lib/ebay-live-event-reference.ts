export function ebayLiveEventId(reference: string) {
  const value = reference.trim()
  if (/^[A-Za-z0-9_-]{1,200}$/.test(value)) return value
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || !["ebay.com", "www.ebay.com"].includes(url.hostname) || url.port || url.username || url.password) return ""
    return /^\/ebaylive\/events\/([A-Za-z0-9_-]{1,200})(?:\/stream)?\/?$/.exec(url.pathname)?.[1] || ""
  } catch {
    return ""
  }
}

export function ebayLiveEventSessionMatches<T extends {
  channel?: string; status?: string; channelEventId?: string; ebayLiveEventId?: string; eventId?: string
}>(eventId: string, sessions: readonly T[]) {
  if (!eventId) return []
  return sessions.filter((session) => session.channel === "ebay_live"
    && !["canceled", "cancelled"].includes(String(session.status || "").toLowerCase())
    && (session.channelEventId || session.ebayLiveEventId || session.eventId || "").trim() === eventId)
}
