export function liveEventIdentity(channel: "ebay_live" | "tiktok_live", eventId = "", sessionNumber = "") {
  const ebay = channel === "ebay_live"
  const remoteId = eventId.trim()
  const eventReference = remoteId ? `${ebay ? "EB" : "TT"}-${remoteId}` : ""
  return {
    channelLabel: ebay ? "eBay Live" : "TikTok LIVE",
    eventReference,
    sessionReference: sessionNumber.trim() || eventReference,
  }
}
