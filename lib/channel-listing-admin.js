const text = (value) => String(value ?? "").trim();

function remoteNumber(value, shopifyType = "") {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return "";
  const id = text(value);
  if (/^[1-9]\d*$/.test(id)) return id;
  const prefix = "gid://shopify/" + shopifyType + "/";
  const legacyId = shopifyType && id.startsWith(prefix) ? id.slice(prefix.length) : "";
  return /^[1-9]\d*$/.test(legacyId) ? legacyId : "";
}

function viewOn(channel, url) {
  return { label: "View on " + channel, url };
}

function sellerPortal(label, url, lookup, account = "") {
  return { label, url, lookup, ...(account && { account }) };
}

function channelListingAdmin(channel, {
  shop, productId, variantId, listingId, offerId, merchantSku, account, environment
} = {}) {
  switch (channel) {
    case "shopify": {
      const store = text(shop).match(/^(?:https:\/\/)?([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\.myshopify\.com\/?$/i)?.[1];
      const product = remoteNumber(productId, "Product");
      if (!store || !product) return;
      const variant = remoteNumber(variantId, "ProductVariant");
      const url = "https://admin.shopify.com/store/" + store.toLowerCase() + "/products/" + product;
      return viewOn("Shopify", variant ? url + "/variants/" + variant : url);
    }
    case "ebay": {
      const item = remoteNumber(listingId);
      if (!item || environment === "sandbox") return;
      if (offerId) {
        // Inventory API listings can be viewed in Seller Hub, which blocks the browser revise form.
        const url = "https://www.ebay.com/sh/lst/active?keyword=" + item + "&source=filterbar&action=search";
        return sellerPortal("View on eBay", url, { label: "item number", value: item });
      }
      return viewOn("eBay", "https://www.ebay.com/sl/list/native?itemId=" + item + "&mode=ReviseItem&site_id=0");
    }
    case "walmart": {
      const sku = text(merchantSku);
      if (!sku || environment !== "production") return;
      const url = "https://seller.walmart.com/catalog/list-items";
      const item = remoteNumber(productId);
      return item
        ? viewOn("Walmart", url + "?itemId=" + item)
        : sellerPortal("Open Walmart Seller Center", url, { label: "Merchant SKU", value: sku });
    }
    case "tiktok": {
      const id = remoteNumber(productId);
      if (!id || environment !== "production") return;
      return viewOn("TikTok Shop", "https://seller-us.tiktok.com/product/edit/" + id);
    }
    case "temu": {
      const goods = remoteNumber(productId);
      if (!goods || !account) return;
      return sellerPortal("Open Temu Seller Center", "https://seller.temu.com/", { label: "Goods ID", value: goods }, account);
    }
    case "whatnot": {
      const id = text(listingId);
      if (!id || environment !== "production") return;
      const sku = text(merchantSku);
      return sellerPortal("Open Whatnot Seller Hub", "https://www.whatnot.com/dashboard/inventory",
        sku ? { label: "Merchant SKU", value: sku } : { label: "Listing ID", value: id });
    }
    case "amazon": {
      const sku = text(merchantSku);
      if (!sku) return;
      const url = new URL("https://sellercentral.amazon.com/myinventory/inventory");
      url.searchParams.set("searchField", "all");
      url.searchParams.set("searchTerm", sku);
      url.searchParams.set("status", "all");
      return sellerPortal("Open Amazon Seller Central", url.toString(), { label: "Merchant SKU", value: sku });
    }
  }
}

module.exports = { channelListingAdmin };
