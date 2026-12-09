const crypto = require("crypto");
const { carrierTrackingUrl, inferCarrierFromTracking } = require("./shipping-carriers");
const { normalizeOutboundSessionCalendar, outboundOperatingDate, outboundSessionMetadata } = require("./outbound-session-calendar");

function text(value) {
  return String(value || "").trim();
}

function iso(value) {
  return value?.toISOString?.() || value || "";
}

function fail(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function positiveInteger(value, maximum = 10000) {
  const parsed = Math.round(Number(value || 0));
  return Number.isFinite(parsed) ? Math.max(0, Math.min(maximum, parsed)) : 0;
}

function publicEvidence(row = {}) {
  const auditId = row.audit_id || "";
  const scanId = row.scan_id || "";
  const id = row.evidence_id || "";
  return {
    id,
    type: row.evidence_type || "exterior",
    status: row.status || "pending",
    contentType: row.content_type || "image/jpeg",
    byteSize: Number(row.byte_size || 0),
    width: Number(row.width || 0),
    height: Number(row.height || 0),
    capturedAt: iso(row.captured_at),
    uploadedAt: iso(row.uploaded_at),
    uploadedByName: row.uploaded_by_name || "",
    failureReason: row.failure_reason || "",
    contentUrl: row.status === "ready" && auditId && scanId && id
      ? `/api/fulfillment/outbound-audits/${encodeURIComponent(auditId)}/scans/${encodeURIComponent(scanId)}/evidence/${encodeURIComponent(id)}/content`
      : "",
  };
}

function publicSession(row = {}) {
  const sequence = Number(row.audit_number || 0);
  const matchedTrackingNumber = row.matched_tracking_number || "";
  const matchedOrderNumber = row.matched_order_number || "";
  return {
    id: row.audit_id || "",
    auditNumber: sequence ? `OA-${String(sequence).padStart(6, "0")}` : "",
    warehouseId: row.warehouse_id || "",
    warehouseName: row.warehouse_name || "",
    carrier: row.carrier || "",
    status: row.status || "open",
    handoffMethod: row.handoff_method || "pickup",
    driverName: row.driver_name || "",
    pickupConfirmation: row.pickup_confirmation || "",
    notes: row.notes || "",
    packageCount: Number(row.package_count || 0),
    matchedCount: Number(row.matched_count || 0),
    unmatchedCount: Number(row.unmatched_count || 0),
    pendingMatchCount: Number(row.pending_match_count || 0),
    multipleMatchCount: Number(row.multiple_match_count || 0),
    carrierBreakdown: normalizeCarrierBreakdown(row.carrier_breakdown),
    evidenceRequired: false,
    evidenceCompleteCount: Number(row.evidence_complete_count || 0),
    evidenceMissingCount: Math.max(0, Number(row.package_count || 0) - Number(row.evidence_complete_count || 0)),
    evidenceOverrideReason: row.evidence_override_reason || "",
    closeOverrideReason: row.close_override_reason || "",
    startedById: row.started_by_id || "",
    startedByName: row.started_by_name || "",
    closedById: row.closed_by_id || "",
    closedByName: row.closed_by_name || "",
    startedAt: iso(row.started_at),
    closedAt: iso(row.closed_at),
    updatedAt: iso(row.updated_at),
    searchMatch: matchedTrackingNumber || matchedOrderNumber ? {
      trackingNumber: matchedTrackingNumber,
      orderNumber: matchedOrderNumber,
    } : null,
  };
}

function normalizeCarrierBreakdown(value = []) {
  let rows = value;
  if (typeof rows === "string") {
    try { rows = JSON.parse(rows); } catch { rows = []; }
  }
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => ({ carrier: text(row?.carrier) || "Other", count: Number(row?.count || 0) }))
    .filter((row) => row.count > 0)
    .sort((left, right) => right.count - left.count || left.carrier.localeCompare(right.carrier));
}

function carrierBreakdownFromScans(scans = []) {
  const counts = new Map();
  for (const scan of scans) {
    const carrier = text(scan?.carrier) || "Other";
    counts.set(carrier, Number(counts.get(carrier) || 0) + 1);
  }
  return normalizeCarrierBreakdown([...counts.entries()].map(([carrier, count]) => ({ carrier, count })));
}

function publicScan(row = {}) {
  const trackingNumber = row.tracking_number || row.tracking_raw || "";
  const carrier = inferCarrierFromTracking(trackingNumber, row.carrier);
  return {
    id: row.scan_id || "",
    clientScanId: row.client_scan_id || "",
    trackingRaw: row.tracking_raw || "",
    trackingNumber,
    trackingNormalized: row.tracking_normalized || "",
    carrier,
    trackingUrl: carrierTrackingUrl(carrier, trackingNumber),
    matchStatus: row.match_status || "unmatched",
    matchingPending: row.match_status === "pending",
    matches: (Array.isArray(row.order_matches) ? row.order_matches : []).map((match) => ({
      ...match,
      channelOrderNumber: text(match?.channelOrderNumber) || text(match?.marketplaceOrderNumber) || text(match?.marketplaceOrderId),
    })),
    evidenceStatus: row.evidence_status || "missing",
    evidenceCount: Number(row.evidence_count || 0),
    evidence: Array.isArray(row.evidence) ? row.evidence.map(publicEvidence) : [],
    liveItemRequired: row.live_item_required === true,
    liveItemStatus: row.live_item_status || (row.live_item_required ? "pending" : "not_required"),
    liveItemExpectedCount: Number(row.live_item_expected_count || 0),
    liveItems: Array.isArray(row.live_item_scans) ? row.live_item_scans : [],
    liveItemScannedCount: Array.isArray(row.live_item_scans) ? row.live_item_scans.length : 0,
    stationName: row.station_name || "",
    stationId: row.station_id || "",
    scannedById: row.scanned_by_id || "",
    scannedByName: row.scanned_by_name || "",
    hostUserId: row.host_user_id || "",
    hostUserName: row.host_user_name || "",
    scannedAt: iso(row.scanned_at),
  };
}

function outboundAuditCsvRow(session, scan, sequence) {
  const joined = (values) => values.filter(Boolean).join(" | ");
  const unique = (values) => joined([...new Set(values)]);
  return {
    sequence,
    audit_number: session.auditNumber,
    status: session.status,
    warehouse: session.warehouseName,
    handoff_carrier: session.carrier || "Any carrier",
    tracking_number: scan.trackingNumber,
    tracking_url: scan.trackingUrl,
    detected_carrier: scan.carrier,
    match_status: scan.matchStatus,
    photo_status: scan.evidenceStatus,
    photo_count: scan.evidenceCount,
    order_numbers: joined(scan.matches.map((match) => match.orderNumber)),
    channel_order_numbers: joined(scan.matches.map((match) => match.channelOrderNumber || match.marketplaceOrderNumber || match.marketplaceOrderId)),
    channels: unique(scan.matches.map((match) => match.channel)),
    shipment_group_ids: unique(scan.matches.map((match) => match.shipmentGroupId)),
    live_item_status: scan.liveItemStatus,
    live_items_scanned: scan.liveItemScannedCount,
    live_items_expected: scan.liveItemExpectedCount,
    actual_skus: joined(scan.liveItems.map((item) => item.sku)),
    actual_titles: joined(scan.liveItems.map((item) => item.title)),
    packing_station: scan.stationName,
    actual_cost: scan.liveItems.reduce((sum, item) => sum + Number(item.cost || 0), 0).toFixed(2),
    sold_price: scan.liveItems.reduce((sum, item) => sum + Number(item.soldPrice || 0), 0).toFixed(2),
    scanned_by: scan.scannedByName,
    scanned_at: scan.scannedAt,
    closed_at: session.closedAt,
    driver_name: session.driverName,
    pickup_confirmation: session.pickupConfirmation,
    notes: session.notes,
    evidence_override_reason: session.evidenceOverrideReason
  };
}

function createOutboundAuditStore(getPool, options = {}) {
  async function pool() {
    const client = getPool();
    if (!client) throw fail("Outbound audits require PostgreSQL.", 503);
    if (typeof options.ensureSchema === "function") await options.ensureSchema();
    return client;
  }

  async function calendar() {
    const settings = typeof options.getSettings === "function" ? await options.getSettings() : {};
    return normalizeOutboundSessionCalendar(settings || {});
  }

  function scheduledSession(row = {}, sessionCalendar = {}, now = new Date()) {
    return { ...publicSession(row), ...outboundSessionMetadata(row, sessionCalendar, now) };
  }

  async function closeExpiredSessions(client, scope = {}, warehouseId = "", suppliedCalendar = null) {
    const sessionCalendar = suppliedCalendar || await calendar();
    const currentOperatingDate = outboundOperatingDate(new Date(), sessionCalendar);
    const open = await client.query(`
      select * from outbound_audit_sessions
      where tenant_id = $1 and company_id = $2 and status = 'open'
        and ($3 = '' or warehouse_id = $3)
      order by started_at
    `, [text(scope.tenantId), text(scope.companyId), text(warehouseId)]);
    const expiredIds = open.rows
      .filter((row) => outboundOperatingDate(row.started_at, sessionCalendar) < currentOperatingDate)
      .map((row) => text(row.audit_id));
    if (!expiredIds.length) return [];
    const result = await client.query(`
      update outbound_audit_sessions set
        status = 'closed',
        close_override_reason = case
          when coalesce(close_override_reason, '') = '' then 'Automatically closed at the configured outbound session rollover.'
          else close_override_reason
        end,
        closed_by_id = coalesce(nullif(closed_by_id, ''), 'system:daily-rollover'),
        closed_by_name = coalesce(nullif(closed_by_name, ''), 'DataPlus operating calendar'),
        closed_at = coalesce(closed_at, now()),
        updated_at = now()
      where tenant_id = $1 and company_id = $2 and status = 'open'
        and audit_id = any($3::text[])
      returning *
    `, [text(scope.tenantId), text(scope.companyId), expiredIds]);
    return result.rows.map((row) => scheduledSession(row, sessionCalendar));
  }

  async function refreshCounts(client, auditId) {
    await client.query(`
      update outbound_audit_sessions session set
        package_count = counts.package_count,
        matched_count = counts.matched_count,
        unmatched_count = counts.unmatched_count,
        pending_match_count = counts.pending_match_count,
        multiple_match_count = counts.multiple_match_count,
        evidence_complete_count = counts.evidence_complete_count,
        updated_at = now()
      from (
        select
          count(*)::integer as package_count,
          count(*) filter (where match_status in ('matched', 'multiple'))::integer as matched_count,
          count(*) filter (where match_status = 'unmatched')::integer as unmatched_count,
          count(*) filter (where match_status = 'pending')::integer as pending_match_count,
          count(*) filter (where match_status = 'multiple')::integer as multiple_match_count,
          count(*) filter (where evidence_count > 0)::integer as evidence_complete_count
        from outbound_audit_scans where audit_id = $1
      ) counts
      where session.audit_id = $1
    `, [auditId]);
  }

  async function list(scope = {}, input = {}) {
    const client = await pool();
    const sessionCalendar = await calendar();
    await closeExpiredSessions(client, scope, "", sessionCalendar);
    const limit = Math.max(1, Math.min(200, Number(input.limit || 50)));
    const query = text(input.query).slice(0, 120);
    const escapedQuery = query.replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escapedQuery}%`;
    const hasQuery = Boolean(query);
    const result = await client.query(`
      select session.*,
        matched_scan.tracking_number as matched_tracking_number,
        matched_scan.order_number as matched_order_number
      from outbound_audit_sessions session
      left join lateral (
        select scan.tracking_number,
          coalesce((
            select coalesce(nullif(match->>'orderNumber', ''), nullif(match->>'channelOrderNumber', ''), nullif(match->>'orderId', ''))
            from jsonb_array_elements(coalesce(scan.order_matches, '[]'::jsonb)) match
            where concat_ws(' ', match->>'orderNumber', match->>'channelOrderNumber', match->>'orderId') ilike $3 escape '\\'
            limit 1
          ), '') as order_number
        from outbound_audit_scans scan
        where scan.audit_id = session.audit_id
          and (scan.tracking_number ilike $3 escape '\\'
            or scan.tracking_raw ilike $3 escape '\\'
            or scan.order_matches::text ilike $3 escape '\\')
        order by scan.scanned_at desc, scan.scan_id desc
        limit 1
      ) matched_scan on $4::boolean
      where session.tenant_id = $1 and session.company_id = $2
        and (not $4::boolean
          or concat('OA-', lpad(session.audit_number::text, 6, '0')) ilike $3 escape '\\'
          or session.warehouse_name ilike $3 escape '\\'
          or session.carrier ilike $3 escape '\\'
          or session.started_by_name ilike $3 escape '\\'
          or session.notes ilike $3 escape '\\'
          or matched_scan.tracking_number is not null)
      order by case when session.status = 'open' then 0 else 1 end, session.started_at desc
      limit $5
    `, [text(scope.tenantId), text(scope.companyId), pattern, hasQuery, limit]);
    return result.rows.map((row) => scheduledSession(row, sessionCalendar));
  }

  async function read(scope = {}, auditId) {
    const client = await pool();
    const sessionCalendar = await calendar();
    await closeExpiredSessions(client, scope, "", sessionCalendar);
    const [sessionResult, scanResult, evidenceResult] = await Promise.all([
      client.query(`select * from outbound_audit_sessions where audit_id = $1 and tenant_id = $2 and company_id = $3 limit 1`, [text(auditId), text(scope.tenantId), text(scope.companyId)]),
      client.query(`
        select scan.* from outbound_audit_scans scan
        join outbound_audit_sessions session on session.audit_id = scan.audit_id
        where scan.audit_id = $1 and session.tenant_id = $2 and session.company_id = $3
        order by scan.scanned_at desc, scan.scan_id desc
      `, [text(auditId), text(scope.tenantId), text(scope.companyId)]),
      client.query(`
        select evidence.* from outbound_audit_evidence evidence
        join outbound_audit_sessions session on session.audit_id = evidence.audit_id
        where evidence.audit_id = $1 and session.tenant_id = $2 and session.company_id = $3
        order by evidence.captured_at desc, evidence.evidence_id desc
      `, [text(auditId), text(scope.tenantId), text(scope.companyId)])
    ]);
    if (!sessionResult.rows.length) return null;
    const evidenceByScan = new Map();
    for (const evidence of evidenceResult.rows) {
      const rows = evidenceByScan.get(evidence.scan_id) || [];
      rows.push(evidence);
      evidenceByScan.set(evidence.scan_id, rows);
    }
    const scans = scanResult.rows.map(row => publicScan({ ...row, evidence: evidenceByScan.get(row.scan_id) || [] }));
    return {
      session: { ...scheduledSession(sessionResult.rows[0], sessionCalendar), carrierBreakdown: carrierBreakdownFromScans(scans) },
      scans
    };
  }

  async function listUnmatched(scope = {}, input = {}) {
    const client = await pool();
    const limit = Math.max(1, Math.min(5000, Number(input.limit || 1000)));
    const trackingValues = [...new Set((Array.isArray(input.trackingValues) ? input.trackingValues : [])
      .map((value) => text(value).replace(/[^a-zA-Z0-9]/g, "").toUpperCase())
      .filter(Boolean))];
    const result = await client.query(`
      select scan.*
      from outbound_audit_scans scan
      join outbound_audit_sessions session on session.audit_id = scan.audit_id
      where session.tenant_id = $1 and session.company_id = $2
        and scan.match_status in ('pending', 'unmatched')
        and ($3 = '' or scan.audit_id = $3)
        and (cardinality($4::text[]) = 0 or scan.tracking_normalized = any($4::text[]))
      order by scan.scanned_at, scan.scan_id
      limit $5
    `, [text(scope.tenantId), text(scope.companyId), text(input.auditId), trackingValues, limit]);
    return result.rows.map((row) => ({ auditId: row.audit_id, scan: publicScan(row) }));
  }

  async function readOrderEvidence(scope = {}, order = {}) {
    const client = await pool();
    const orderKeys = [...new Set([
      order.id,
      order.orderNumber,
      order.internalOrderNumber,
      order.marketplaceOrderNumber,
      order.channelOrderNumber,
    ].map(text).filter(Boolean))];
    if (!orderKeys.length) return [];
    const matchDocuments = orderKeys.flatMap((key) => [
      JSON.stringify([{ orderId: key }]),
      JSON.stringify([{ orderNumber: key }]),
    ]);
    const matchPredicates = matchDocuments.map((_, index) => `scan.order_matches @> $${index + 3}::jsonb`).join(" or ");
    const result = await client.query(`
      select evidence.*, scan.tracking_number, scan.carrier, scan.scanned_by_name, scan.scanned_at,
        session.audit_number, session.status as audit_status
      from outbound_audit_evidence evidence
      join outbound_audit_scans scan on scan.scan_id = evidence.scan_id and scan.audit_id = evidence.audit_id
      join outbound_audit_sessions session on session.audit_id = evidence.audit_id
      where session.tenant_id = $1 and session.company_id = $2 and evidence.status = 'ready'
        and (${matchPredicates})
      order by evidence.captured_at desc, evidence.evidence_id desc
    `, [text(scope.tenantId), text(scope.companyId), ...matchDocuments]);
    return result.rows.map((row) => ({
      ...publicEvidence(row),
      auditNumber: row.audit_number ? `OA-${String(row.audit_number).padStart(6, "0")}` : "",
      auditStatus: row.audit_status || "",
      trackingNumber: row.tracking_number || "",
      carrier: row.carrier || "",
      scannedByName: row.scanned_by_name || "",
      scannedAt: iso(row.scanned_at),
    }));
  }

  async function start(scope = {}, input = {}, actor = {}) {
    const client = await pool();
    const sessionCalendar = await calendar();
    const currentOperatingDate = outboundOperatingDate(new Date(), sessionCalendar);
    const warehouseId = text(input.warehouseId);
    const warehouseName = text(input.warehouseName);
    if (!warehouseId) throw fail("Choose the warehouse performing this outbound audit.");
    const connection = await client.connect();
    try {
      await connection.query("begin");
      await connection.query("select pg_advisory_xact_lock(hashtext($1))", [
        `outbound-audit:${text(scope.tenantId)}:${text(scope.companyId)}:${warehouseId}`
      ]);
      await closeExpiredSessions(connection, scope, warehouseId, sessionCalendar);
      const existing = await connection.query(`
        select * from outbound_audit_sessions
        where tenant_id = $1 and company_id = $2 and warehouse_id = $3 and status = 'open'
        order by started_at desc
        for update
      `, [text(scope.tenantId), text(scope.companyId), warehouseId]);
      const currentSession = existing.rows.find((row) => outboundOperatingDate(row.started_at, sessionCalendar) === currentOperatingDate);
      if (currentSession) {
        await connection.query("update outbound_audit_sessions set carrier = '' where audit_id = $1", [text(currentSession.audit_id)]);
        currentSession.carrier = "";
        await connection.query("commit");
        return { ...scheduledSession(currentSession, sessionCalendar), reused: true };
      }
      const result = await connection.query(`
        insert into outbound_audit_sessions (
          audit_id, tenant_id, company_id, warehouse_id, warehouse_name, carrier,
          handoff_method, status, notes, started_by_id, started_by_name
        ) values ($1,$2,$3,$4,$5,$6,$7,'open',$8,$9,$10)
        returning *
      `, [
        crypto.randomUUID(), text(scope.tenantId), text(scope.companyId), warehouseId,
        warehouseName, "", text(input.handoffMethod) || "pickup", text(input.notes),
        text(actor.id), text(actor.name || actor.username) || "DataPlus user"
      ]);
      await connection.query("commit");
      return { ...scheduledSession(result.rows[0], sessionCalendar), reused: false };
    } catch (error) {
      await connection.query("rollback").catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }

  async function recordScan(scope = {}, auditId, input = {}, actor = {}) {
    const client = await pool();
    const sessionCalendar = await calendar();
    const currentOperatingDate = outboundOperatingDate(new Date(), sessionCalendar);
    const trackingRaw = text(input.trackingRaw);
    const trackingNormalized = text(input.trackingNormalized).toUpperCase();
    if (!trackingRaw || !trackingNormalized) throw fail("Scan or enter a valid tracking barcode.");
    const connection = await client.connect();
    try {
      await connection.query("begin");
      const sessionLookup = await connection.query(`
        select warehouse_id from outbound_audit_sessions
        where audit_id = $1 and tenant_id = $2 and company_id = $3
        limit 1
      `, [text(auditId), text(scope.tenantId), text(scope.companyId)]);
      if (!sessionLookup.rows.length) throw fail("Outbound audit not found.", 404);
      const warehouseId = text(sessionLookup.rows[0].warehouse_id);
      await connection.query("select pg_advisory_xact_lock(hashtext($1))", [
        `outbound-audit:${text(scope.tenantId)}:${text(scope.companyId)}:${warehouseId}`
      ]);
      const sessionResult = await connection.query(`
        select * from outbound_audit_sessions
        where audit_id = $1 and tenant_id = $2 and company_id = $3
        for update
      `, [text(auditId), text(scope.tenantId), text(scope.companyId)]);
      if (!sessionResult.rows.length) throw fail("Outbound audit not found.", 404);
      const requestedSession = sessionResult.rows[0];
      let sessionRow = requestedSession;
      let effectiveAuditId = text(auditId);
      let rolledOverFrom = null;
      const requestedOperatingDate = outboundOperatingDate(requestedSession.started_at, sessionCalendar);
      if (requestedOperatingDate !== currentOperatingDate) {
        await closeExpiredSessions(connection, scope, warehouseId, sessionCalendar);
        const todayResult = await connection.query(`
          select * from outbound_audit_sessions
          where tenant_id = $1 and company_id = $2 and warehouse_id = $3 and status = 'open'
          order by started_at desc
          for update
        `, [text(scope.tenantId), text(scope.companyId), warehouseId]);
        const currentSession = todayResult.rows.find((row) => outboundOperatingDate(row.started_at, sessionCalendar) === currentOperatingDate);
        if (currentSession) {
          sessionRow = currentSession;
        } else {
          const created = await connection.query(`
            insert into outbound_audit_sessions (
              audit_id, tenant_id, company_id, warehouse_id, warehouse_name, carrier,
              handoff_method, status, started_by_id, started_by_name
            ) values ($1,$2,$3,$4,$5,$6,$7,'open',$8,$9)
            returning *
          `, [
            crypto.randomUUID(), text(scope.tenantId), text(scope.companyId), warehouseId,
            text(requestedSession.warehouse_name), "",
            text(requestedSession.handoff_method) || "pickup", text(actor.id),
            text(actor.name || actor.username) || "DataPlus user"
          ]);
          sessionRow = created.rows[0];
        }
        effectiveAuditId = text(sessionRow.audit_id);
        rolledOverFrom = scheduledSession({ ...requestedSession, status: "closed" }, sessionCalendar);
      } else if (requestedSession.status !== "open") {
        throw fail("This outbound audit is closed and cannot accept more scans.", 409);
      }

      const matches = Array.isArray(input.matches) ? input.matches.slice(0, 100) : [];
      const matchStatus = input.matchPending === true ? "pending" : matches.length > 1 ? "multiple" : matches.length === 1 ? "matched" : "unmatched";
      const clientScanId = text(input.clientScanId) || crypto.randomUUID();
      const inserted = await connection.query(`
        insert into outbound_audit_scans (
          scan_id, audit_id, client_scan_id, tracking_raw, tracking_number,
          tracking_normalized, carrier, match_status, order_matches,
          live_item_required, live_item_status, live_item_expected_count,
          station_name, station_id, scanned_by_id, scanned_by_name, host_user_id, host_user_name
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        on conflict do nothing
        returning *
      `, [
        crypto.randomUUID(), effectiveAuditId, clientScanId, trackingRaw,
        text(input.trackingNumber) || trackingRaw, trackingNormalized, text(input.carrier),
        matchStatus, JSON.stringify(matches), input.liveItemRequired === true,
        input.liveItemRequired === true ? "pending" : "not_required",
        positiveInteger(input.liveItemExpectedCount), text(input.stationName).slice(0, 80), text(input.stationId).slice(0, 100),
        text(actor.id), text(actor.name || actor.username) || "DataPlus user",
        text(input.hostUserId), text(input.hostUserName).slice(0, 120)
      ]);
      let row = inserted.rows[0];
      let duplicate = false;
      if (!row) {
        const existing = await connection.query(`
          select * from outbound_audit_scans
          where audit_id = $1 and (client_scan_id = $2 or tracking_normalized = $3)
          order by scanned_at desc limit 1
        `, [effectiveAuditId, clientScanId, trackingNormalized]);
        row = existing.rows[0];
        duplicate = true;
        if (row) {
          if (input.matchPending !== true) {
            const refreshed = await connection.query(`
              update outbound_audit_scans set
                tracking_number = $1,
                carrier = $2,
                match_status = $3,
                order_matches = $4::jsonb,
                live_item_required = $5,
                live_item_expected_count = $6,
                live_item_status = case
                  when $6 > 0 and jsonb_array_length(live_item_scans) >= $6 then 'complete'
                  when $5 or jsonb_array_length(live_item_scans) > 0 then 'pending'
                  else 'not_required'
                end
              where scan_id = $7
              returning *
            `, [
              text(input.trackingNumber) || trackingRaw, text(input.carrier), matchStatus,
              JSON.stringify(matches), input.liveItemRequired === true,
              positiveInteger(input.liveItemExpectedCount), row.scan_id
            ]);
            row = refreshed.rows[0] || row;
          }
          await refreshCounts(connection, effectiveAuditId);
          const refreshedSession = await connection.query("select * from outbound_audit_sessions where audit_id = $1", [effectiveAuditId]);
          sessionRow = refreshedSession.rows[0] || sessionRow;
        }
      } else {
        const countUpdate = await connection.query(`
          update outbound_audit_sessions set
            package_count = package_count + 1,
            matched_count = matched_count + $1,
            unmatched_count = unmatched_count + $2,
            pending_match_count = pending_match_count + $3,
            multiple_match_count = multiple_match_count + $4,
            updated_at = now()
          where audit_id = $5
          returning *
        `, [
          matchStatus === "matched" || matchStatus === "multiple" ? 1 : 0,
          matchStatus === "unmatched" ? 1 : 0,
          matchStatus === "pending" ? 1 : 0,
          matchStatus === "multiple" ? 1 : 0,
          effectiveAuditId
        ]);
        sessionRow = countUpdate.rows[0] || sessionRow;
      }
      const carrierBreakdown = await connection.query(`
        select coalesce(nullif(carrier, ''), 'Other') as carrier, count(*)::integer as count
        from outbound_audit_scans
        where audit_id = $1
        group by coalesce(nullif(carrier, ''), 'Other')
      `, [effectiveAuditId]);
      sessionRow.carrier_breakdown = carrierBreakdown.rows;
      await connection.query("commit");
      return { scan: publicScan(row), session: scheduledSession(sessionRow, sessionCalendar), duplicate, rolledOverFrom };
    } catch (error) {
      await connection.query("rollback").catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }

  async function replaceScanMatches(scope = {}, auditId, scanId, input = {}) {
    const client = await pool();
    const matches = Array.isArray(input.matches) ? input.matches.slice(0, 100) : [];
    const matchStatus = matches.length > 1 ? "multiple" : matches.length === 1 ? "matched" : "unmatched";
    const result = await client.query(`
      update outbound_audit_scans scan set
        tracking_number = $1,
        carrier = $2,
        match_status = $3,
        order_matches = $4::jsonb,
        live_item_required = $5,
        live_item_status = case
          when $6 > 0 and jsonb_array_length(scan.live_item_scans) >= $6 then 'complete'
          when $5 or jsonb_array_length(scan.live_item_scans) > 0 then 'pending'
          else 'not_required'
        end,
        live_item_expected_count = $6
      from outbound_audit_sessions session
      where scan.scan_id = $7 and scan.audit_id = $8
        and session.audit_id = scan.audit_id and session.tenant_id = $9 and session.company_id = $10
      returning scan.*
    `, [text(input.trackingNumber), text(input.carrier), matchStatus, JSON.stringify(matches), input.liveItemRequired === true, positiveInteger(input.liveItemExpectedCount), text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)]);
    if (!result.rows.length) throw fail("Outbound audit scan not found.", 404);
    await refreshCounts(client, text(auditId));
    return publicScan(result.rows[0]);
  }

  async function recordLiveItem(scope = {}, auditId, scanId, item = {}, actor = {}) {
    const client = await pool();
    await closeExpiredSessions(client, scope);
    const clientScanId = text(item.clientScanId);
    if (!clientScanId) throw fail("The item scan identifier is missing.");
    const publicItem = {
      ...item,
      clientScanId,
      scannedById: text(actor.id),
      scannedByName: text(actor.name || actor.username) || "DataPlus user",
      scannedAt: item.scannedAt || new Date().toISOString()
    };
    const result = await client.query(`
      update outbound_audit_scans scan set
        live_item_scans = scan.live_item_scans || jsonb_build_array($1::jsonb),
        live_item_status = case
          when scan.live_item_expected_count > 0 and jsonb_array_length(scan.live_item_scans) + 1 >= scan.live_item_expected_count then 'complete'
          else 'pending'
        end
      from outbound_audit_sessions session
      where scan.scan_id = $2 and scan.audit_id = $3
        and session.audit_id = scan.audit_id and session.tenant_id = $4 and session.company_id = $5
        and session.status = 'open' and scan.live_item_status <> 'complete'
        and not exists (
          select 1 from jsonb_array_elements(scan.live_item_scans) saved
          where saved->>'clientScanId' = $6
        )
      returning scan.*
    `, [JSON.stringify(publicItem), text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId), clientScanId]);
    if (result.rows.length) return { scan: publicScan(result.rows[0]), item: publicItem, duplicate: false };
    const existing = await client.query(`
      select scan.* from outbound_audit_scans scan
      join outbound_audit_sessions session on session.audit_id = scan.audit_id
      where scan.scan_id = $1 and scan.audit_id = $2 and session.tenant_id = $3 and session.company_id = $4
      limit 1
    `, [text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)]);
    if (!existing.rows.length) throw fail("Outbound item scan not found.", 404);
    const scan = publicScan(existing.rows[0]);
    const duplicate = scan.liveItems.find((saved) => text(saved.clientScanId) === clientScanId);
    if (duplicate) return { scan, item: duplicate, duplicate: true };
    if (scan.liveItemStatus === "complete") throw fail("Every item in this package has already been scanned.", 409);
    throw fail("This item cannot be added because the outbound handoff is no longer open.", 409);
  }

  async function removeLiveItem(scope = {}, auditId, scanId, clientScanId) {
    const client = await pool();
    await closeExpiredSessions(client, scope);
    const itemScanId = text(clientScanId);
    if (!itemScanId) throw fail("Choose the scanned item to remove.");
    const connection = await client.connect();
    try {
      await connection.query("begin");
      const result = await connection.query(`
        select scan.*, session.status as session_status
        from outbound_audit_scans scan
        join outbound_audit_sessions session on session.audit_id = scan.audit_id
        where scan.scan_id = $1 and scan.audit_id = $2
          and session.tenant_id = $3 and session.company_id = $4
        for update of scan
      `, [text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)]);
      if (!result.rows.length) throw fail("Outbound item scan not found.", 404);
      const row = result.rows[0];
      if (row.session_status !== "open") throw fail("Closed outbound audits cannot be edited.", 409);
      const savedItems = Array.isArray(row.live_item_scans) ? row.live_item_scans : [];
      const removedItem = savedItems.find((item) => text(item.clientScanId) === itemScanId);
      if (!removedItem) throw fail("That scanned item is no longer in this package.", 404);
      if (removedItem.verificationOnly !== true) {
        throw fail("Inventory-assigned Live item scans require an audited stock reversal and cannot be removed here.", 409);
      }
      const remainingItems = savedItems.filter((item) => text(item.clientScanId) !== itemScanId);
      const expectedCount = positiveInteger(row.live_item_expected_count);
      const nextStatus = expectedCount > 0 && remainingItems.length >= expectedCount
        ? "complete"
        : row.live_item_required === true || remainingItems.length > 0
          ? "pending"
          : "not_required";
      const updated = await connection.query(`
        update outbound_audit_scans set live_item_scans = $1::jsonb, live_item_status = $2
        where scan_id = $3 and audit_id = $4
        returning *
      `, [JSON.stringify(remainingItems), nextStatus, text(scanId), text(auditId)]);
      await connection.query("commit");
      return { scan: publicScan(updated.rows[0]), item: removedItem };
    } catch (error) {
      await connection.query("rollback").catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }

  async function createEvidenceIntent(scope = {}, auditId, scanId, input = {}, actor = {}) {
    const client = await pool();
    await closeExpiredSessions(client, scope);
    const evidenceId = text(input.evidenceId) || crypto.randomUUID();
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(evidenceId)) throw fail("Invalid evidence upload identifier.");
    const contentType = text(input.contentType).toLowerCase();
    if (contentType !== "image/jpeg") throw fail("Outbound evidence must be uploaded as a JPEG image.", 415);
    const requestedBytes = Math.round(Number(input.byteSize || 0));
    if (!Number.isFinite(requestedBytes) || requestedBytes <= 0 || requestedBytes > 1_572_864) {
      throw fail("Outbound evidence must be a non-empty JPEG no larger than 1.5 MB.", 413);
    }
    const byteSize = requestedBytes;
    const storageKey = `${text(auditId)}/${text(scanId)}/${evidenceId}.jpg`;
    const capturedAt = input.capturedAt && !Number.isNaN(Date.parse(input.capturedAt)) ? new Date(input.capturedAt) : new Date();
    const connection = await client.connect();
    try {
      await connection.query("begin");
      const result = await connection.query(`
        insert into outbound_audit_evidence (
          evidence_id, audit_id, scan_id, tenant_id, company_id, evidence_type,
          status, storage_backend, storage_key, file_name, content_type, byte_size,
          width, height, captured_at, uploaded_by_id, uploaded_by_name
        )
        select $1, scan.audit_id, scan.scan_id, session.tenant_id, session.company_id, 'exterior',
          'pending', 'filesystem', $2, $3, 'image/jpeg', $4, $5, $6, $7, $8, $9
        from outbound_audit_scans scan
        join outbound_audit_sessions session on session.audit_id = scan.audit_id
        where scan.scan_id = $10 and scan.audit_id = $11
          and session.tenant_id = $12 and session.company_id = $13
        on conflict (evidence_id) do update set updated_at = now()
          where outbound_audit_evidence.audit_id = excluded.audit_id
            and outbound_audit_evidence.scan_id = excluded.scan_id
        returning *
      `, [
        evidenceId, storageKey, `${evidenceId}.jpg`, byteSize,
        positiveInteger(input.width), positiveInteger(input.height), capturedAt,
        text(actor.id), text(actor.name || actor.username) || "DataPlus user",
        text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)
      ]);
      if (!result.rows.length) throw fail("The outbound scan was not found.", 404);
      await connection.query(`
        update outbound_audit_scans set evidence_status = case when evidence_count > 0 then 'complete' else 'uploading' end
        where scan_id = $1 and audit_id = $2
      `, [text(scanId), text(auditId)]);
      await connection.query("commit");
      return { evidence: publicEvidence(result.rows[0]), storageKey };
    } catch (error) {
      await connection.query("rollback").catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }

  async function readEvidence(scope = {}, auditId, scanId, evidenceId) {
    const client = await pool();
    const result = await client.query(`
      select evidence.* from outbound_audit_evidence evidence
      join outbound_audit_sessions session on session.audit_id = evidence.audit_id
      where evidence.evidence_id = $1 and evidence.scan_id = $2 and evidence.audit_id = $3
        and session.tenant_id = $4 and session.company_id = $5
      limit 1
    `, [text(evidenceId), text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)]);
    return result.rows[0] || null;
  }

  async function completeEvidence(scope = {}, auditId, scanId, evidenceId, input = {}) {
    const client = await pool();
    const connection = await client.connect();
    try {
      await connection.query("begin");
      const result = await connection.query(`
        update outbound_audit_evidence evidence set
          status = 'ready', byte_size = $1, sha256 = $2, failure_reason = null,
          uploaded_at = now(), updated_at = now()
        from outbound_audit_sessions session
        where evidence.evidence_id = $3 and evidence.scan_id = $4 and evidence.audit_id = $5
          and session.audit_id = evidence.audit_id and session.tenant_id = $6 and session.company_id = $7
        returning evidence.*
      `, [positiveInteger(input.byteSize, 1_572_864), text(input.sha256), text(evidenceId), text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)]);
      if (!result.rows.length) throw fail("Outbound evidence upload not found.", 404);
      await connection.query(`
        update outbound_audit_scans scan set
          evidence_count = counts.ready_count,
          evidence_status = case when counts.ready_count > 0 then 'complete' else 'failed' end
        from (select count(*) filter (where status = 'ready')::integer as ready_count from outbound_audit_evidence where scan_id = $1) counts
        where scan.scan_id = $1 and scan.audit_id = $2
      `, [text(scanId), text(auditId)]);
      await refreshCounts(connection, text(auditId));
      await connection.query("commit");
      return publicEvidence(result.rows[0]);
    } catch (error) {
      await connection.query("rollback").catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }

  async function failEvidence(scope = {}, auditId, scanId, evidenceId, reason) {
    const client = await pool();
    await client.query(`
      update outbound_audit_evidence evidence set status = 'failed', failure_reason = $1, updated_at = now()
      from outbound_audit_sessions session
      where evidence.evidence_id = $2 and evidence.scan_id = $3 and evidence.audit_id = $4
        and session.audit_id = evidence.audit_id and session.tenant_id = $5 and session.company_id = $6
    `, [text(reason).slice(0, 500), text(evidenceId), text(scanId), text(auditId), text(scope.tenantId), text(scope.companyId)]);
    await client.query(`
      update outbound_audit_scans set evidence_status = case when evidence_count > 0 then 'complete' else 'failed' end
      where scan_id = $1 and audit_id = $2
    `, [text(scanId), text(auditId)]);
  }

  async function close(scope = {}, auditId, input = {}, actor = {}) {
    const client = await pool();
    const sessionCalendar = await calendar();
    const overrideReason = text(input.evidenceOverrideReason);
    const completionOverrideReason = text(input.completionOverrideReason);
    const result = await client.query(`
      update outbound_audit_sessions set
        status = 'closed',
        handoff_method = $1,
        driver_name = $2,
        pickup_confirmation = $3,
        notes = case when $4 <> '' then $4 else notes end,
        evidence_override_reason = case when $5 <> '' then $5 else evidence_override_reason end,
        close_override_reason = case when $6 <> '' then $6 else close_override_reason end,
        closed_by_id = $7,
        closed_by_name = $8,
        closed_at = now(),
        updated_at = now()
      where audit_id = $9 and tenant_id = $10 and company_id = $11
        and status = 'open' and (package_count > 0 or $6 <> '')
        and ($6 <> '' or not exists (
          select 1 from outbound_audit_scans scan
          where scan.audit_id = outbound_audit_sessions.audit_id
            and scan.live_item_required = true and scan.live_item_status <> 'complete'
        ))
      returning *
    `, [
      text(input.handoffMethod) || "pickup", text(input.driverName), text(input.pickupConfirmation),
      text(input.notes), overrideReason, completionOverrideReason, text(actor.id), text(actor.name || actor.username) || "DataPlus user",
      text(auditId), text(scope.tenantId), text(scope.companyId)
    ]);
    if (!result.rows.length) {
      const existing = await read(scope, auditId);
      if (!existing) throw fail("Outbound audit not found.", 404);
      if (existing.session.status !== "open") return existing.session;
      const incompleteLiveScans = existing.scans.filter((scan) => scan.liveItemRequired && scan.liveItemStatus !== "complete");
      if (incompleteLiveScans.length && !completionOverrideReason) throw fail(`Scan every item for ${incompleteLiveScans.length} Live shipment${incompleteLiveScans.length === 1 ? "" : "s"}, or enter a supervisor completion override reason.`, 409);
      if (!existing.session.packageCount && !completionOverrideReason) throw fail("Scan at least one package, or enter a supervisor completion override reason to close an empty audit.", 409);
      throw fail("This audit could not be closed. Refresh it and review its remaining exceptions.", 409);
    }
    return scheduledSession(result.rows[0], sessionCalendar);
  }

  return { list, read, listUnmatched, readOrderEvidence, start, recordScan, replaceScanMatches, recordLiveItem, removeLiveItem, createEvidenceIntent, readEvidence, completeEvidence, failEvidence, close };
}

module.exports = { createOutboundAuditStore, publicSession, publicScan, publicEvidence, outboundAuditCsvRow };
