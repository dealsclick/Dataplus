import { ebayLiveEventSessionMatches } from "./ebay-live-event-reference.ts"

type Session = {
  id: string; sessionNumber?: string; channel?: string; status?: string
  channelEventId?: string; ebayLiveEventId?: string; eventId?: string
  scheduledStartAt?: string; updatedAt?: string; createdAt?: string; ebayEventLastOrderAt?: string
}
type TikTokEvent = {
  accountId?: string; liveId?: string; status?: string; assigned?: boolean
  dataPlusSessionId?: string; dataPlusSessionNumber?: string
  startTime?: string; firstSeenAt?: string; updatedAt?: string
}
type ActiveBroadcast = {
  accountId?: string; liveId?: string; matched?: boolean; sessionId?: string; sessionNumber?: string
  startTime?: string; checkedAt?: string
}
type EbayEvent = { eventId: string; lastOrderAt: string; orderCount?: number }
type BaseRow<S> = { key: string; session?: S; activityAt?: string }
type LiveEventRow<S, T, A> =
  | (BaseRow<S> & { kind: "tiktok"; event?: T; broadcast?: A; sessionReference?: string; live: boolean })
  | (BaseRow<S> & { kind: "ebay"; event: EbayEvent; ambiguous: boolean })
  | (BaseRow<S> & { kind: "session"; session: S })

export function buildLiveEventRows<S extends Session, T extends TikTokEvent, A extends ActiveBroadcast>(
  sessions: readonly S[], tiktokEvents: readonly T[], ebayEvents: readonly EbayEvent[], broadcasts: readonly A[],
): LiveEventRow<S, T, A>[] {
  const rows: LiveEventRow<S, T, A>[] = []
  const linkedSessionIds = new Set<string>()
  const tiktokRooms = new Map<string, { event?: T; broadcast?: A }>()
  const roomKey = ({ accountId, liveId }: TikTokEvent | ActiveBroadcast) => JSON.stringify([accountId || "", liveId || ""])
  for (const event of tiktokEvents) {
    const key = roomKey(event)
    if (event.liveId && !tiktokRooms.has(key)) tiktokRooms.set(key, { event })
  }
  for (const broadcast of broadcasts) {
    if (!broadcast.liveId) continue
    const key = roomKey(broadcast)
    const room = tiktokRooms.get(key) || {}
    if (!room.broadcast || (broadcast.matched && !room.broadcast.matched)) tiktokRooms.set(key, { ...room, broadcast })
  }
  for (const [key, { event, broadcast }] of tiktokRooms) {
    const activeLink = broadcast?.matched && (broadcast.sessionId || broadcast.sessionNumber)
    const id = (activeLink ? broadcast?.sessionId : event?.assigned ? event.dataPlusSessionId : "") || ""
    const number = (activeLink ? broadcast?.sessionNumber : event?.assigned ? event.dataPlusSessionNumber : "") || ""
    const session = (id || number) ? sessions.find(candidate => candidate.channel === "tiktok_live"
      && (id ? candidate.id === id : candidate.sessionNumber === number)) : undefined
    if (session) linkedSessionIds.add(session.id)
    rows.push({
      kind: "tiktok", key: `tiktok-${key}`, event, broadcast, session, sessionReference: number || id,
      activityAt: broadcast?.startTime || event?.startTime || event?.firstSeenAt || event?.updatedAt || broadcast?.checkedAt,
      live: Boolean(broadcast || event?.status === "live"),
    })
  }
  const seenEbay = new Set<string>()
  for (const event of ebayEvents) {
    if (!event.eventId || seenEbay.has(event.eventId)) continue
    seenEbay.add(event.eventId)
    const matches = ebayLiveEventSessionMatches(event.eventId, sessions)
    const session = matches.length === 1 ? matches[0] : undefined
    if (session) linkedSessionIds.add(session.id)
    rows.push({ kind: "ebay", key: `ebay-${event.eventId}`, session, event, ambiguous: matches.length > 1, activityAt: event.lastOrderAt })
  }
  for (const session of sessions) {
    if (linkedSessionIds.has(session.id)) continue
    rows.push({ kind: "session", key: `session-${session.id}`, session, activityAt: session.ebayEventLastOrderAt || session.scheduledStartAt || session.updatedAt || session.createdAt })
  }
  const timestamp = (date?: string) => Date.parse(date || "") || 0
  const liveRank = (row: LiveEventRow<S, T, A>) => row.kind === "tiktok" && row.live ? 1 : 0
  return rows.sort((a, b) => liveRank(b) - liveRank(a) || timestamp(b.activityAt) - timestamp(a.activityAt) || a.key.localeCompare(b.key))
}
