const crypto = require("node:crypto");
const { publicSession, publicScan, publicEvidence, outboundAuditCsvRow } = require("./outbound-audit-store");
const { normalizeOutboundSessionCalendar, outboundSessionMetadata } = require("./outbound-session-calendar");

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
const asArray = (value) => Array.isArray(value) ? value : [];
const asDate = (value) => value?.toISOString?.() || value || "";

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
  const warehouseTimeZone = normalizeOutboundSessionCalendar({ timeZone: settings.organizationTimezone }).timeZone;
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

  // Warehouse audit tables hold LINQ records only. The caller enforces that scope.
  const warehouseAudits = limited((await client.query(`
    select audit_id, audit_number, status, warehouse_id, supplier_id, audit_payload - 'lines' as audit_payload,
      to_char(created_at at time zone $3, 'YYYY-MM-DD') as audit_date, created_at, updated_at
    from warehouse_audits where created_at >= ($1::date::timestamp at time zone $3)
      and created_at < (($2::date + 1)::timestamp at time zone $3)
    order by created_at, audit_id limit $4`, [range.from, range.to, warehouseTimeZone, MAX_ROWS + 1])).rows);
  const auditIds = warehouseAudits.map((row) => row.audit_id);
  const lines = limited((await client.query(`
    select audit_id, line_id, sku, barcode, line_payload from warehouse_audit_lines
    where audit_id=any($1::text[]) order by audit_id, position, line_id limit $2`, [auditIds, MAX_ROWS + 1])).rows);
  const media = limited((await client.query(`
    select audit_id, line_id, media_key, mime_type, updated_at::text as version
    from warehouse_audit_media where audit_id=any($1::text[])
    order by audit_id, line_id, media_key limit $2`, [auditIds, MAX_ROWS + 1])).rows);
  const linesByAudit = groupBy(lines, "audit_id");
  const mediaByLine = groupBy(media.map((row) => ({ ...row, lineKey: JSON.stringify([row.audit_id, row.line_id]) })), "lineKey");
  const warehouse = warehouseAudits.map((row) => {
    const payload = row.audit_payload || {};
    const receivingDocuments = asArray(payload.receivingDocuments).map((doc) => ({
      ...auditFields(doc),
      url: doc.id && doc.storageKey ? assetUrl({
        kind: "attachment", auditId: row.audit_id, fileId: String(doc.id), version: String(doc.storageKey),
      }) : "",
    }));
    return {
      ...auditFields(payload),
      id: row.audit_id,
      auditNumber: payload.auditNumber || row.audit_number || row.audit_id,
      auditDate: row.audit_date,
      status: payload.status || row.status || "",
      warehouseId: payload.warehouseId || row.warehouse_id || "",
      supplierId: payload.supplierId || row.supplier_id || "",
      createdAt: payload.createdAt || asDate(row.created_at),
      updatedAt: payload.updatedAt || asDate(row.updated_at),
      receivingDocuments,
      lines: (linesByAudit.get(row.audit_id) || []).map((line) => {
        const photos = (mediaByLine.get(JSON.stringify([row.audit_id, line.line_id])) || []).map((photo) => ({
          contentType: photo.mime_type,
          url: assetUrl({ kind: "warehouse", auditId: row.audit_id, recordId: line.line_id, fileId: photo.media_key, version: photo.version }),
        }));
        const details = auditFields(line.line_payload || {});
        return {
          ...details, id: line.line_id, sku: details.sku || line.sku || "", barcode: details.barcode || line.barcode || "",
          image: photos[0]?.url || details.image || "", images: photos.length ? photos.map(({ url }) => url) : details.images || [],
          photos,
        };
      }),
    };
  });
  return { timeZones: { outbound: calendar.timeZone, warehouse: warehouseTimeZone }, outbound, warehouse };
}

function csvCell(value) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^(?:\s*[=+\-@]|[\t\r\n])/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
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

const extraColumns = {
  channel_order_numbers: "Marketplace order numbers", channels: "Marketplace / channel",
  shipment_group_ids: "Shipment groups", shipment_id: "Shipment ID", order_status: "Order status",
  scan_id: "Package scan ID", sequence: "Sequence", handoff_carrier: "Handoff carrier",
  tracking_url: "Carrier tracking URL", match_status: "Match status", photo_status: "Photo status", photo_count: "Photo count",
  live_item_status: "UPC status", live_items_scanned: "UPCs scanned", live_items_expected: "UPCs expected",
  actual_skus: "Actual SKUs", actual_titles: "Actual item titles", packing_station: "Packing station",
  actual_cost: "Actual cost", sold_price: "Sold price", closed_at: "Closed at (ET)", driver_name: "Driver",
  pickup_confirmation: "Pickup confirmation", notes: "Audit notes", evidence_override_reason: "Evidence override reason",
  verification: "Item verification", audit_reason: "Audit reason", supplier: "Supplier", purchase_order: "Purchase order",
  title: "Item title", bin: "Bin", expected_qty: "Expected quantity", review_status: "Review status",
};
const columns = ["Audit type", "Audit number", "Audit date", "Warehouse", "Audit status", "Record type", "Record ID",
  "Tracking", "Carrier", "DataPlus order numbers", "SKU", "Barcode", "Quantity", "Recorded by", "Recorded at (ET)", "File URL",
  "Photo URLs", ...Object.values(extraColumns), "Details (JSON)"];

function rangeCsv(payload) {
  const rows = [columns.map(csvCell).join(",")];
  const add = (kind, audit, date, recordType, record, fields = {}) => {
    const { tracking, carrier, orders, sku, barcode, quantity, actor, at, url, photos, extra = {} } = fields;
    rows.push([kind, audit.auditNumber, date, audit.warehouseName, audit.status, recordType, record.id,
      tracking, carrier, orders, sku, barcode, quantity, actor, formatAuditExportTime(at), url, photos,
      ...Object.keys(extraColumns).map((key) => key === "closed_at" ? formatAuditExportTime(extra[key]) : extra[key]),
      JSON.stringify(record, (_key, value) => typeof value === "string" ? formatAuditExportTime(value) : value)].map(csvCell).join(","));
  };
  for (const { session, scans } of payload.outbound) {
    const date = session.operatingDate;
    add("Outbound", session, date, "Audit", session, { actor: session.startedByName, at: session.startedAt,
      extra: { handoff_carrier: session.carrier || "Any carrier", closed_at: session.closedAt, notes: session.notes,
        driver_name: session.driverName, pickup_confirmation: session.pickupConfirmation, evidence_override_reason: session.evidenceOverrideReason } });
    for (const [index, scan] of scans.entries()) {
      const regular = outboundAuditCsvRow(session, scan, index + 1);
      const extra = { ...regular, scan_id: scan.id };
      const fields = { tracking: scan.trackingNumber, carrier: scan.carrier, orders: regular.order_numbers, actor: scan.scannedByName, at: scan.scannedAt, extra };
      add("Outbound", session, date, "Package", scan, { ...fields, photos: scan.evidence.map((photo) => photo.contentUrl).filter(Boolean).join("\n") });
      for (const match of scan.matches) {
        add("Outbound", session, date, "Order match", { ...match, id: match.orderId }, { ...fields, orders: match.orderNumber,
          extra: { scan_id: scan.id, channel_order_numbers: match.channelOrderNumber || match.marketplaceOrderNumber || match.marketplaceOrderId,
            channels: match.channel, shipment_group_ids: match.shipmentGroupId, shipment_id: match.shipmentId, order_status: match.status } });
      }
      for (const item of scan.liveItems) {
        const verification = item.verificationOnly
          ? item.verificationMatched === true ? "Verified" : item.verificationMatched === false ? "SKU mismatch" : "Recorded"
          : "Inventory assigned";
        add("Outbound", session, date, "Scanned UPC", { ...item, id: item.clientScanId }, { ...fields, orders: item.orderNumber,
          sku: item.sku, barcode: item.barcode, quantity: 1, actor: item.scannedByName, at: item.scannedAt,
          extra: { scan_id: scan.id, channel_order_numbers: item.channelOrderNumber, shipment_group_ids: item.shipmentGroupId,
            title: item.title, actual_cost: item.cost, sold_price: item.soldPrice, verification } });
      }
      for (const photo of scan.evidence) add("Outbound", session, date, "Photo", photo, { ...fields,
        actor: photo.uploadedByName || scan.scannedByName, at: photo.capturedAt || photo.uploadedAt || scan.scannedAt, url: photo.contentUrl });
    }
  }
  for (const { lines, receivingDocuments, ...audit } of payload.warehouse) {
    const context = { audit_reason: audit.reasonLabel || audit.reason, supplier: audit.supplierName,
      purchase_order: audit.linkedPurchaseOrderNumber || audit.externalPurchaseOrderNumber };
    add("Warehouse", audit, audit.auditDate, "Audit", audit, { actor: audit.createdBy, at: audit.createdAt, extra: context });
    for (const line of lines) {
      const fields = { sku: line.sku, barcode: line.barcode, quantity: line.countedQty ?? line.count ?? line.quantity,
        actor: line.lastScannedBy || line.scannedBy, at: line.lastScannedAt || line.scannedAt,
        extra: { ...context, title: line.title, bin: line.locationBin, expected_qty: line.expectedQty, review_status: line.reviewStatus } };
      add("Warehouse", audit, audit.auditDate, "Item", line, { ...fields, photos: line.photos.map((photo) => photo.url).join("\n") });
      for (const photo of line.photos) add("Warehouse", audit, audit.auditDate, "Photo", photo, { ...fields, url: photo.url });
    }
    for (const document of receivingDocuments) add("Warehouse", audit, audit.auditDate, "Receiving document", document, { actor: document.createdBy, at: document.createdAt, url: document.url });
  }
  return `\uFEFF${rows.join("\r\n")}\r\n`;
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
        const auditCount = audits.outbound.length + audits.warehouse.length;
        if (!auditCount) throw error("No audits were found in this date range.", 404);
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
        return { id, ...range, expiresAt, auditCount, csvUrl: `${origin}${PUBLIC_PATH}/${token}/audits.csv`, jsonUrl: `${origin}${PUBLIC_PATH}/${token}/audits.json` };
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
        expires_at as "expiresAt", audit_count as "auditCount", created_by as "createdBy"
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
    async report(token) {
      if (!TOKEN.test(token)) return null;
      const result = await (await db()).query(`select payload from audit_range_exports
        where token_hash=$1 and expires_at>now() and tenant_id=$2 and company_id=$3`,
      [tokenHash(token), allowedScope.tenantId, allowedScope.companyId]);
      return result.rows[0]?.payload || null;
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

module.exports = { PUBLIC_PATH, publicHeaders, dateRange, rangeCsv, formatAuditExportTime, createAuditRangeExportStore };
