const assert = require("node:assert/strict");
const test = require("node:test");
const { channelListingAdmin } = require("../lib/channel-listing-admin");

test("Shopify admin resolves a numeric product ID and the exact selected variant GID", () => {
  const listing = {
    shop: "example-store.myshopify.com",
    productId: "gid://shopify/Product/61234",
    variantId: "gid://shopify/ProductVariant/67845806817584",
  };
  assert.deepEqual(channelListingAdmin("shopify", listing), {
    label: "View on Shopify",
    url: "https://admin.shopify.com/store/example-store/products/61234/variants/67845806817584",
  });
  assert.equal(channelListingAdmin("shopify", { ...listing, productId: "61234", variantId: "" }).url,
    "https://admin.shopify.com/store/example-store/products/61234");
  assert.equal(channelListingAdmin("shopify", { ...listing, productId: listing.variantId }), undefined);
  assert.equal(channelListingAdmin("shopify", { ...listing, shop: "example-store.myshopify.com.evil.invalid" }), undefined);
});

test("eBay targets the seller revise page and leaves unlinked items and sandbox without a production link", () => {
  const admin = new URL(channelListingAdmin("ebay", { listingId: "256319494218" }).url);
  assert.equal(admin.pathname, "/sl/list/native");
  assert.equal(admin.searchParams.get("itemId"), "256319494218");
  assert.equal(admin.searchParams.get("mode"), "ReviseItem");
  const inventoryApiListing = channelListingAdmin("ebay", { listingId: "256319494218", offerId: "80000018" });
  const sellerHub = new URL(inventoryApiListing.url);
  assert.equal(sellerHub.pathname, "/sh/lst/active");
  assert.equal(sellerHub.searchParams.get("keyword"), "256319494218");
  assert.deepEqual(inventoryApiListing.lookup, { label: "item number", value: "256319494218" });
  assert.equal(channelListingAdmin("ebay", { listingId: "256319494218", environment: "sandbox" }), undefined);
  assert.equal(channelListingAdmin("ebay", { listingId: "https://www.ebay.com/itm/256319494218" }), undefined);
});

test("Temu shows the selected account and goods ID beside its Seller Center link", () => {
  const id = "601100102331121";
  const first = channelListingAdmin("temu", { productId: id, account: "First shop" });
  const second = channelListingAdmin("temu", { productId: "601100102331122", account: "Second shop" });
  assert.equal(first.url, "https://seller.temu.com/");
  assert.deepEqual(first.lookup, { label: "Goods ID", value: id });
  assert.equal(first.account, "First shop");
  assert.equal(second.account, "Second shop");
  assert.equal(second.lookup.value, "601100102331122");
  assert.equal(channelListingAdmin("temu", { productId: id }), undefined);
});

test("Walmart and TikTok use linked item IDs, with SKU lookup when Walmart has no item ID", () => {
  assert.equal(channelListingAdmin("walmart", {
    productId: "123456789", merchantSku: "KIT-42", environment: "production",
  }).url, "https://seller.walmart.com/catalog/list-items?itemId=123456789");
  const walmart = channelListingAdmin("walmart", { merchantSku: "KIT-42", environment: "production" });
  assert.deepEqual(walmart.lookup, { label: "Merchant SKU", value: "KIT-42" });
  const tiktok = { productId: "1729382256910274683", environment: "production" };
  assert.equal(channelListingAdmin("tiktok", tiktok).url, "https://seller-us.tiktok.com/product/edit/1729382256910274683");
  assert.equal(channelListingAdmin("tiktok", { ...tiktok, environment: "development" }), undefined);
});

test("Seller inventory navigation preserves the original merchant SKU text", () => {
  const merchantSku = "PACK 4/A&+B";
  const amazon = new URL(channelListingAdmin("amazon", { merchantSku }).url);
  assert.equal(amazon.origin, "https://sellercentral.amazon.com");
  assert.equal(amazon.searchParams.get("searchTerm"), merchantSku);
  const whatnot = channelListingAdmin("whatnot", { listingId: "listing-001", merchantSku, environment: "production" });
  assert.equal(whatnot.url, "https://www.whatnot.com/dashboard/inventory");
  assert.equal(whatnot.lookup.value, merchantSku);
  assert.equal(channelListingAdmin("whatnot", { listingId: "listing-001", environment: "staging" }), undefined);
});
