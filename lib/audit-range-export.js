const crypto = require("node:crypto");
const XLSX = require("xlsx");
const { publicSession, publicScan, publicEvidence } = require("./outbound-audit-store");
const { normalizeOutboundSessionCalendar, outboundSessionMetadata } = require("./outbound-session-calendar");
const { canonicalCarrierName, carrierTrackingUrl, inferCarrierFromTracking, isCarrierProviderPlaceholder, normalizeTrackingNumber } = require("./shipping-carriers");
const { carrierDeliveryStatus } = require("./fulfillment-tracking");
const { canonicalTrackingValue } = require("./tracking-barcode");

const PUBLIC_PATH = "/api/public/audit-exports";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MAX_ROWS = 30000;
const MAX_BYTES = 32 * 1024 * 1024;
const publicHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

function error(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function dateRange(from, to) {
  const valid = (value) => {
    if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!valid(from) || !valid(to) || from > to) throw error("Choose a valid start and end date in order.");
  return { from, to };
}

const newToken = () => crypto.randomBytes(32).toString("base64url");
const tokenHash = (token) => crypto.createHash("sha256").update(token).digest("hex");

function auditFields(value) {
  if (Array.isArray(value)) return value.map(auditFields);
  if (typeof value === "string" && /^(?:data:|\/api\/(?:warehouse-audits|fulfillment\/outbound-audits)\/)/i.test(value)) return "";
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !/^(storage_?key|encoded_?content|base64|content_?base64|data_?url|password|password_?hash|secret|token|access_?token|api_?key)$/i.test(key))
    .map(([key, field]) => [key, auditFields(field)]));
}

function limited(rows) {
  if (rows.length > MAX_ROWS) throw error("This export is too large. Choose a shorter date range.", 413);
  return rows;
}

function groupBy(rows, key) {
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row[key])) grouped.set(row[key], []);
    grouped.get(row[key]).push(row);
  }
  return grouped;
}

async function readRange(client, scope, range, settings, assetUrl) {
  const calendar = normalizeOutboundSessionCalendar(settings);
  const sessions = limited((await client.query(`
    select * from outbound_audit_sessions
    where tenant_id=$1 and company_id=$2
      and started_at >= (($3::date - 7)::timestamp at time zone $5)
      and started_at < (($4::date + 2)::timestamp at time zone $5)
    order by started_at, audit_id limit $6`,
  [scope.tenantId, scope.companyId, range.from, range.to, calendar.timeZone, MAX_ROWS + 1])).rows)
    .map((row) => ({ ...publicSession(row), ...outboundSessionMetadata(row, calendar) }))
    .filter((session) => session.operatingDate >= range.from && session.operatingDate <= range.to);
  const sessionIds = sessions.map(({ id }) => id);
  const scans = limited((await client.query(`
    select * from outbound_audit_scans where audit_id=any($1::text[])
    order by scanned_at, scan_id limit $2`, [sessionIds, MAX_ROWS + 1])).rows);
  const evidence = limited((await client.query(`
    select * from outbound_audit_evidence
    where audit_id=any($1::text[]) and tenant_id=$2 and company_id=$3
    order by captured_at, evidence_id limit $4`,
  [sessionIds, scope.tenantId, scope.companyId, MAX_ROWS + 1])).rows);
  const scansByAudit = groupBy(scans, "audit_id");
  const evidenceByScan = groupBy(evidence, "scan_id");
  const outbound = sessions.map((session) => ({
    session,
    scans: (scansByAudit.get(session.id) || []).map((row) => ({
      ...auditFields(publicScan(row)),
      evidence: (evidenceByScan.get(row.scan_id) || []).map((photo) => ({
        ...publicEvidence(photo),
        contentUrl: photo.status === "ready" ? assetUrl({
          kind: "outbound", auditId: row.audit_id, recordId: row.scan_id, fileId: photo.evidence_id, version: photo.sha256 || "",
        }) : "",
      })),
    })),
  }));

  return { timeZones: { outbound: calendar.timeZone }, outbound };
}

function csvCell(value) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text)) text = `'${text}`;
  return `"${text.replace(/[\r\n]+/g, " ").replace(/"/g, '""')}"`;
}

const easternFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true, timeZoneName: "short",
});
const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function formatAuditExportTime(value) {
  if (!instant.test(value || "") || !Number.isFinite(Date.parse(value))) return value;
  const p = Object.fromEntries(easternFormat.formatToParts(new Date(value)).map(({ type, value: part }) => [type, part]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${p.dayPeriod} ${p.timeZoneName}`;
}

const columns = [
  "Audit type", "Audit number", "Audit date", "Warehouse", "Audit status", "Tracking number", "Carrier",
  "Photo URL", "Delivery status", "Last carrier update received (ET)",
  "DataPlus order numbers", "Recorded by", "Recorded at (ET)", "Marketplace order numbers",
  "Marketplace / channel", "Shipment groups", "Shipment ID", "Carrier tracking URL",
  "Match status", "Photo count", "UPCs scanned", "UPCs expected", "Closed at (ET)", "Driver",
  "Pickup confirmation", "Audit notes", "Evidence override reason", "Item verification", "Item title",
];

const distinct = (values) => [...new Set(values.filter(Boolean))];
const join = (values) => distinct(values).join(" | ");

function verificationLabel(item) {
  if (!item.verificationOnly) return "Inventory assigned";
  if (item.verificationMatched === true) return "Verified";
  if (item.verificationMatched === false) return "SKU mismatch";
  return "Recorded";
}

function trackingKeys(scan) {
  return distinct([scan.trackingNumber, scan.trackingNormalized, scan.trackingRaw]
    .map((value) => normalizeTrackingNumber(value).toLowerCase())).filter((value) => value.length >= 4 && value.length <= 120);
}

const carrierUpdateTime = (update) => Date.parse(update?.receivedAt) || 0;

async function addOutboundCarrierUpdates(client, payload, scope) {
  const scans = payload.outbound.flatMap(({ scans }) => scans);
  const keys = distinct(scans.flatMap(trackingKeys));
  if (!keys.length) return payload;
  // Match the indexed shipment tracking value and keep order payloads out of the report.
  const result = await client.query(`
    select regexp_replace(lower(tracking.tracking_number), '[^a-z0-9]', '', 'g') as key,
      shipment.value->>'carrierDeliveryStatus' as delivery_status,
      shipment.value->>'carrierStatusReceivedAt' as received_at,
      shipment.value->>'carrierStatus' as carrier_status,
      shipment.value->>'trackingStatus' as tracking_status,
      shipment.value->>'trackingRefreshError' as refresh_error,
      case when tracking.provider = 'temu' then shipment.value->'temuDeliveryUpdate' end as temu_update,
      shipment.value->>'carrierTrackingSource' as carrier_source,
      tracking.tracking_checked_at
    from order_shipment_tracking tracking
    join order_records orders on orders.order_id = tracking.order_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(orders.raw->'shipments') = 'array' then orders.raw->'shipments' else '[]'::jsonb end
    ) with ordinality as shipment(value, position)
    where nullif(tracking.tracking_number, '') is not null
      and regexp_replace(lower(tracking.tracking_number), '[^a-z0-9]', '', 'g') = any($1::text[])
      and orders.tenant_id = $2 and orders.company_id = $3
      and lower(coalesce(orders.status, '')) <> 'deleted'
      and coalesce(nullif(shipment.value->>'id', ''), tracking.order_id || ':shipment:' || (shipment.position - 1)::text) = tracking.shipment_id
      and (nullif(shipment.value->>'carrierDeliveryStatus', '') is not null
        or shipment.value->>'carrierTrackingSource' in ('ups_api', 'usps_api', 'veeqo')
        or (tracking.provider = 'temu' and shipment.value->'temuDeliveryUpdate'->>'status' is not null))
    order by tracking.order_id, tracking.shipment_id`, [keys, scope.tenantId, scope.companyId]);
  const latest = new Map();
  for (const row of result.rows) {
    const verifiedSource = row.delivery_status || ["ups_api", "usps_api", "veeqo"].includes(row.carrier_source);
    const carrierStatus = verifiedSource
      ? carrierDeliveryStatus(row.delivery_status || row.carrier_status) || carrierDeliveryStatus(row.tracking_status) : "";
    const received = carrierStatus && (row.received_at || (!row.refresh_error && row.tracking_checked_at));
    const receivedAt = received && Number.isFinite(Date.parse(received)) ? new Date(received).toISOString() : "";
    const carrierUpdate = carrierStatus ? { status: carrierStatus, receivedAt } : null;
    const temuStatus = carrierDeliveryStatus(row.temu_update?.status);
    const temuUpdate = temuStatus && Number.isFinite(Date.parse(row.temu_update.receivedAt))
      ? { status: temuStatus, receivedAt: row.temu_update.receivedAt, source: "Temu" } : null;
    for (const update of [carrierUpdate, temuUpdate]) {
      if (update && (!latest.has(row.key) || carrierUpdateTime(update) > carrierUpdateTime(latest.get(row.key)))) latest.set(row.key, update);
    }
  }
  for (const scan of scans) {
    const update = trackingKeys(scan).map((key) => latest.get(key)).filter(Boolean)
      .sort((left, right) => carrierUpdateTime(right) - carrierUpdateTime(left))[0];
    if (update) scan.carrierUpdate = update;
  }
  return payload;
}

function packageCsvRow(records) {
  const { session, scan, tracking } = records[0];
  const recordedCarrier = records.map(({ scan: recording }) => String(recording.carrier || "").trim())
    .find((name) => name && !/^(?:any carrier|other|unknown)$/i.test(name) && !isCarrierProviderPlaceholder(name));
  const carrier = canonicalCarrierName(recordedCarrier) || inferCarrierFromTracking(tracking) || "Unknown";
  const matches = records.flatMap(({ scan: recording }) => recording.matches);
  const orderPairs = new Map();
  for (const match of matches) {
    const order = match.orderNumber || "";
    const marketplace = match.channelOrderNumber || match.marketplaceOrderNumber || match.marketplaceOrderId || "";
    if (order || marketplace) orderPairs.set(JSON.stringify([order, marketplace]), { order, marketplace });
  }
  const references = [...orderPairs.values()];
  const referenceColumn = (key) => references.some((ref) => ref[key])
    ? references.map((ref) => ref[key] || "—").join(" | ")
    : "";
  const photos = distinct(records.flatMap(({ scan: recording }) => recording.evidence.map((photo) => photo.contentUrl)));
  const matchedScan = records.find(({ scan: recording }) => recording.matches.length)?.scan || scan;
  const itemScan = records.find(({ scan: recording }) => recording.liveItems.length)?.scan || scan;
  const items = itemScan.liveItems;
  const carrierUpdate = records.map(({ scan: recording }) => recording.carrierUpdate).filter(Boolean)
    .sort((left, right) => carrierUpdateTime(right) - carrierUpdateTime(left))[0];
  const deliveryStatus = carrierUpdate?.status?.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase()) || "No carrier update";
  return [
    "Outbound", session.auditNumber, session.operatingDate, session.warehouseName, session.status, tracking, carrier,
    photos.join(" | "), deliveryStatus, formatAuditExportTime(carrierUpdate?.receivedAt),
    referenceColumn("order"), scan.scannedByName, formatAuditExportTime(scan.scannedAt),
    referenceColumn("marketplace"), join(matches.map((match) => match.channel)), join(matches.map((match) => match.shipmentGroupId)),
    join(matches.map((match) => match.shipmentId)), scan.trackingUrl || carrierTrackingUrl(carrier, tracking),
    matchedScan.matchStatus, photos.length, itemScan.liveItemScannedCount, itemScan.liveItemExpectedCount,
    formatAuditExportTime(session.closedAt), session.driverName, session.pickupConfirmation, session.notes, session.evidenceOverrideReason,
    items.map(verificationLabel).join(" | "), items.map((item) => item.title || item.sku || "—").join(" | "),
  ];
}

function trackingRows(payload) {
  const recordings = payload.outbound.flatMap(({ session, scans }) => scans.map((scan) => {
    const tracking = String(scan.trackingNumber || scan.trackingRaw || "").trim();
    return { session, scan, tracking, key: scan.trackingNormalized || canonicalTrackingValue(tracking) || tracking.toUpperCase() };
  })).filter(({ tracking }) => tracking);
  const scanTime = ({ scan }) => Date.parse(scan.scannedAt) || 0;
  const packages = groupBy(recordings, "key");
  for (const records of packages.values()) records.sort((left, right) => scanTime(right) - scanTime(left));
  return [...packages.values()].sort((left, right) => scanTime(left[0]) - scanTime(right[0])).map(packageCsvRow);
}

function rangeCsv(payload) {
  const rows = [columns, ...trackingRows(payload)].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

function excelDate(cell) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{1,2}):(\d{2}):(\d{2}) (AM|PM) (EST|EDT))?$/.exec(cell.v);
  if (!parts) return;
  const [, year, month, day, hour, minute, second, period, zone] = parts;
  const hour24 = hour ? Number(hour) % 12 + (period === "PM" ? 12 : 0) : 0;
  cell.t = "n";
  cell.v = Date.UTC(Number(year), Number(month) - 1, Number(day), hour24, Number(minute || 0), Number(second || 0)) / 86400000 + 25569;
  cell.z = zone ? `yyyy-mm-dd h:mm:ss AM/PM "${zone}"` : "yyyy-mm-dd";
}

function rangeWorkbook(payload) {
  const rows = trackingRows(payload);
  const sheet = XLSX.utils.aoa_to_sheet([columns, ...rows]);
  const textColumns = ["Tracking number", "DataPlus order numbers", "Marketplace order numbers", "Shipment groups", "Shipment ID"].map((name) => columns.indexOf(name));
  const dateColumns = ["Audit date", "Last carrier update received (ET)", "Recorded at (ET)", "Closed at (ET)"].map((name) => columns.indexOf(name));
  const linkColumns = ["Photo URL", "Carrier tracking URL"].map((name) => columns.indexOf(name));
  const widths = { "Tracking number": 30, "Marketplace order numbers": 33, "Photo URL": 52, "Carrier tracking URL": 52,
    "Last carrier update received (ET)": 37, "Recorded at (ET)": 32, "Closed at (ET)": 32, "Audit notes": 42, "Item title": 45 };
  sheet["!cols"] = columns.map((name) => ({ wch: widths[name] || Math.max(14, name.length + 3) }));
  sheet["!autofilter"] = { ref: sheet["!ref"] };
  for (let row = 1; row <= rows.length; row += 1) {
    const cell = (column) => sheet[XLSX.utils.encode_cell({ r: row, c: column })];
    for (const column of textColumns) {
      const entry = cell(column);
      if (entry) entry.z = "@";
    }
    for (const column of dateColumns) {
      const entry = cell(column);
      if (entry) excelDate(entry);
    }
    for (const column of linkColumns) {
      const entry = cell(column);
      if (entry && /^https?:\/\/\S+$/i.test(entry.v)) entry.l = { Target: entry.v };
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Outbound Packages");
  return XLSX.write(workbook, { bookType: "xlsx", type: "buffer", compression: true });
}

function createAuditRangeExportStore(getPool, ensureSchema, allowedScope) {
  async function db() {
    const pool = getPool();
    if (!pool) throw error("Audit exports require PostgreSQL.", 503);
    await ensureSchema();
    return pool;
  }

  function authorize(scope) {
    if (scope?.tenantId !== allowedScope.tenantId || scope?.companyId !== allowedScope.companyId) {
      throw error("Cross-audit sharing is only available in the LINQ workspace.", 403);
    }
  }

  return {
    async create(scope, input, { origin, actor, settings = {} }) {
      authorize(scope);
      const range = dateRange(input?.from, input?.to);
      const id = crypto.randomUUID();
      const token = newToken();
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      const assets = [];
      const assetUrl = (locator) => {
        if (assets.length >= MAX_ROWS) throw error("This export has too many attachments. Choose a shorter date range.", 413);
        const key = newToken();
        assets.push({ token_hash: tokenHash(key), locator });
        return `${origin}${PUBLIC_PATH}/image/${key}`;
      };
      const client = await (await db()).connect();
      try {
        await client.query("begin isolation level repeatable read");
        await client.query("set local statement_timeout = '25s'");
        const audits = await readRange(client, scope, range, settings, assetUrl);
        const auditCount = audits.outbound.length;
        if (!auditCount) throw error("No outbound audits were found in this date range.", 404);
        const payload = JSON.stringify({ ...range, exportedAt: new Date().toISOString(), expiresAt, ...audits });
        if (Buffer.byteLength(payload) > MAX_BYTES) throw error("This export is too large. Choose a shorter date range.", 413);
        await client.query("delete from audit_range_exports where expires_at <= now()");
        await client.query(`insert into audit_range_exports
          (export_id, tenant_id, company_id, token_hash, date_from, date_to, created_by, expires_at, audit_count, payload)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, scope.tenantId, scope.companyId, tokenHash(token), range.from, range.to, actor, expiresAt, auditCount, payload]);
        await client.query(`insert into audit_range_export_assets (token_hash, export_id, locator)
          select asset.token_hash, $1::uuid, asset.locator from jsonb_to_recordset($2::jsonb) as asset(token_hash text, locator jsonb)`,
        [id, JSON.stringify(assets)]);
        await client.query("commit");
        const reportUrl = `${origin}${PUBLIC_PATH}/${token}/audits`;
        return { id, ...range, expiresAt, auditCount, xlsxUrl: `${reportUrl}.xlsx`, csvUrl: `${reportUrl}.csv`, jsonUrl: `${reportUrl}.json` };
      } catch (err) {
        await client.query("rollback").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    async list(scope) {
      authorize(scope);
      const result = await (await db()).query(`select export_id as id, date_from::text as "from", date_to::text as "to",
        expires_at as "expiresAt",
        case when payload ? 'warehouse' then jsonb_array_length(payload->'outbound') else audit_count end as "auditCount",
        created_by as "createdBy"
        from audit_range_exports where tenant_id=$1 and company_id=$2 and expires_at>now() order by created_at desc`,
      [scope.tenantId, scope.companyId]);
      return result.rows;
    },
    async revoke(scope, id) {
      authorize(scope);
      if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return false;
      const result = await (await db()).query("delete from audit_range_exports where tenant_id=$1 and company_id=$2 and export_id=$3", [scope.tenantId, scope.companyId, id]);
      return result.rowCount === 1;
    },
    async report(token, { includeCarrierUpdates = true } = {}) {
      if (!TOKEN.test(token)) return null;
      const client = await db();
      const result = await client.query(`select (payload - 'warehouse') #- '{timeZones,warehouse}' as payload from audit_range_exports
        where token_hash=$1 and expires_at>now() and tenant_id=$2 and company_id=$3`,
      [tokenHash(token), allowedScope.tenantId, allowedScope.companyId]);
      const payload = result.rows[0]?.payload || null;
      return payload && includeCarrierUpdates ? addOutboundCarrierUpdates(client, payload, allowedScope) : payload;
    },
    async asset(token) {
      if (!TOKEN.test(token)) return null;
      const result = await (await db()).query(`select a.locator from audit_range_export_assets a
        join audit_range_exports e using (export_id)
        where a.token_hash=$1 and e.expires_at>now() and e.tenant_id=$2 and e.company_id=$3`,
      [tokenHash(token), allowedScope.tenantId, allowedScope.companyId]);
      return result.rows[0]?.locator || null;
    },
  };
}

module.exports = { PUBLIC_PATH, publicHeaders, dateRange, rangeCsv, rangeWorkbook, formatAuditExportTime, addOutboundCarrierUpdates, createAuditRangeExportStore };
