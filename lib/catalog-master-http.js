function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvRows(rows) {
  if (!rows.length) return "";
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return [headers, ...rows.map((row) => headers.map((header) => row[header]))]
    .map((row) => row.map(csvCell).join(","))
    .join("\n");
}

function createCatalogMasterHttp({ service, readProduct, readConnections, readListingActivity, verifyListingVariant, parseBody, sendJson, sendCsv, scope }) {
  return async function catalogMasterHttp(req, res, url, user) {
    if (!url.pathname.startsWith("/api/catalog/master-products/")) return false;
    const parts = url.pathname.split("/").filter(Boolean);
    const key = parts[3] ? decodeURIComponent(parts[3]) : "";
    try {
      if (req.method === "GET" && parts.length === 5 && parts[4] === "lookup") {
        sendJson(res, 200, { master: await service.lookup(scope, { masterSku: key }) });
        return true;
      }
      if (req.method === "GET" && parts.length === 5 && parts[4] === "identity") {
        sendJson(res, 200, { master: await service.lookup(scope, { productId: key }) });
        return true;
      }
      if (req.method === "GET" && parts.length === 5 && parts[4] === "suppliers") {
        sendJson(res, 200, { group: await service.readSupplierGroup(scope, key) });
        return true;
      }

      const master = /^DP\d+$/i.test(key) ? await service.lookup(scope, { masterSku: key }) : null;
      const product = await readProduct(master?.primarySku || key);
      if (!product) {
        sendJson(res, 404, { error: "Catalog product not found." });
        return true;
      }
      const connections = await readConnections();
      const actorId = String(user?.id || "unknown");

      if (req.method === "GET" && parts.length === 4) {
        sendJson(res, 200, await service.read(scope, product, connections));
        return true;
      }

      if (req.method === "POST" && parts[4] === "ensure" && parts.length === 5) {
        await service.ensure(scope, product, actorId);
        sendJson(res, 200, await service.read(scope, product, connections));
        return true;
      }

      if (req.method === "POST" && parts[4] === "candidates" && parts[5] === "scan" && parts.length === 6) {
        await service.scanCandidates(scope, product, actorId);
        sendJson(res, 200, await service.read(scope, product, connections));
        return true;
      }

      if (req.method === "PATCH" && parts[4] === "candidates" && parts[5] && parts.length === 6) {
        const body = await parseBody(req);
        await service.reviewCandidate(scope, product, decodeURIComponent(parts[5]), String(body.status || ""), actorId);
        sendJson(res, 200, await service.read(scope, product, connections));
        return true;
      }

      if (req.method === "PUT" && parts[4] === "merchant-skus" && parts[5] && parts.length === 6) {
        const body = await parseBody(req);
        const accountId = decodeURIComponent(parts[5]);
        if (body.addVariant === true && !verifyListingVariant) {
          sendJson(res, 503, { error: "Listing verification is unavailable." });
          return true;
        }
        const mapping = body.addVariant === true ? await verifyListingVariant(accountId, body) : body;
        await service.saveMerchantSku(scope, product, accountId, mapping, actorId);
        sendJson(res, 200, await service.read(scope, product, connections));
        return true;
      }

      if (req.method === "GET" && parts[4] === "merchant-skus.csv" && parts.length === 5) {
        const data = await service.read(scope, product, connections);
        if (!data.assigned) {
          sendJson(res, 409, { error: "Create the product's DP master identity before exporting Merchant SKUs." });
          return true;
        }
        const normalized = url.searchParams.get("format") === "normalized";
        const activity = normalized && readListingActivity ? await readListingActivity(product, data.normalizedMerchantSkuRows) : new Map();
        const rows = normalized
          ? data.normalizedMerchantSkuRows.map((row) => ({
            Master_SKU: data.master.masterSku,
            Company: row.companyId,
            Channel: row.channel,
            Account: row.account,
            Merchant_SKU: row.merchantSku,
            Account_ID: row.accountId,
            Units_per_sale: row.unitsPerPack,
            Remote_product_ID: row.remoteIds?.productId,
            Remote_variant_ID: row.remoteIds?.sellerSkuId || row.remoteIds?.variantId,
            Listing_ID: row.remoteIds?.listingId,
            Mapping_status: row.status,
            Marketplace_price: activity.get(row.shadowId)?.currentPrice?.amount,
            Price_currency: activity.get(row.shadowId)?.currentPrice?.currency,
            Marketplace_stock: activity.get(row.shadowId)?.currentQuantity,
            Marketplace_checked_at: activity.get(row.shadowId)?.checkedAt,
            Marketplace_updated_at: activity.get(row.shadowId)?.updatedAt || activity.get(row.shadowId)?.listingStatusAt,
            Last_price_sent: activity.get(row.shadowId)?.priceSent?.amount,
            Last_price_sent_currency: activity.get(row.shadowId)?.priceSent?.currency,
            Last_price_sent_at: activity.get(row.shadowId)?.priceSent?.at,
            Last_inventory_sent: activity.get(row.shadowId)?.inventorySent?.length ? JSON.stringify(activity.get(row.shadowId).inventorySent) : "",
          }))
          : data.members.map((member) => ({
            Master_SKU: data.master.masterSku,
            Existing_product_sku: member.existingProductSku,
            Supplier: member.supplier,
            Supplier_SKU: member.supplierSku,
            mfr_part_number: member.mfrPartNumber,
            UPC: member.barcode,
            Cost: member.cost,
            Supplier_stock: member.supplierStock,
            ...data.exportFields,
          }));
        const fallback = normalized
          ? [{ Master_SKU: data.master.masterSku, Company: scope.companyId, Channel: "", Account: "", Merchant_SKU: "", Account_ID: "", Units_per_sale: "", Remote_product_ID: "", Remote_variant_ID: "" }]
          : [{ Master_SKU: data.master.masterSku, Existing_product_sku: product.sku || key, ...data.exportFields }];
        sendCsv(res, csvRows(rows.length ? rows : fallback), `${data.master.masterSku}-merchant-skus.csv`);
        return true;
      }

      sendJson(res, 404, { error: "Master product route not found." });
    } catch (error) {
      sendJson(res, error.statusCode || 500, { error: error.statusCode ? error.message : req.method === "GET" ? "Master product data could not be loaded." : "Master product data could not be saved." });
    }
    return true;
  };
}

module.exports = { createCatalogMasterHttp, csvRows };
