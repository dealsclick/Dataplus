const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const database = fs.readFileSync(path.join(root, "db.js"), "utf8");
const purchasing = fs.readFileSync(path.join(root, "web", "src", "components", "purchasing-route.tsx"), "utf8");
const purchaseOrderDetail = fs.readFileSync(path.join(root, "web", "src", "components", "purchasing-workspaces.tsx"), "utf8");

const searchRouteStart = server.indexOf('url.pathname === "/api/purchasing/purchase-order-search"');
const searchRouteEnd = server.indexOf('url.pathname === "/api/purchasing/work"', searchRouteStart);
assert.ok(searchRouteStart >= 0 && searchRouteEnd > searchRouteStart, "global purchase-order search route must exist");
const searchRoute = server.slice(searchRouteStart, searchRouteEnd);
assert.match(searchRoute, /listPurchaseOrders\(\{ query, limit, includeDeleted: true \}\)/, "global search must include every PO lifecycle status");
assert.match(searchRoute, /compactQuery\.length < 2/, "global search must reject punctuation-only and one-character scans");

const routeStart = server.indexOf('url.pathname === "/api/purchasing/work"');
const routeEnd = server.indexOf('url.pathname === "/api/purchasing/supplier-returns"', routeStart);
assert.ok(routeStart >= 0 && routeEnd > routeStart, "purchasing work route must exist");
const route = server.slice(routeStart, routeEnd);

assert.match(route, /excludeStatuses: historyStatuses/, "the initial purchasing request must exclude historical POs");
assert.match(route, /statuses: historyStatusesByScope\[scope\]/, "history tabs must request only their own PO statuses");
assert.match(route, /compact: true/, "the active purchasing workspace must strip heavy PO history fields");
assert.match(route, /readOpenPurchaseRequirementOrders/, "stale completed orders must be filtered before full sourcing hydration");
assert.match(route, /suppressedRequirementCount/, "the workspace must report closed requirements excluded from active queues");
assert.match(route, /countPurchaseOrdersByStatus/, "the light initial payload must retain accurate tab counts");
assert.match(route, /countPurchaseOrderReturnsNeedingAttention/, "supplier-return attention must not require loading every historical PO");
assert.match(route, /limit: pageSize, offset: \(page - 1\) \* pageSize/, "purchase-order work lists must use database paging");
assert.match(route, /pagination: \{ page, pageSize, total/, "history responses must describe their database page");
assert.match(route, /Math\.max\(25, Number\(url\.searchParams\.get\("pageSize"\) \|\| 25\)\)/, "purchase-order APIs must default to 25 rows per page");
assert.doesNotMatch(route, /summarizeSupplierReturns\(db\.purchaseOrders/, "the active workspace must not derive return counts from a full PO history payload");

const poRouteStart = server.indexOf('url.pathname === "/api/purchase-orders/reference-data"');
const poRouteEnd = server.indexOf('parts[1] === "inventory"', poRouteStart);
assert.ok(poRouteStart >= 0 && poRouteEnd > poRouteStart, "purchase-order detail and mutation routes must exist");
const poRoutes = server.slice(poRouteStart, poRouteEnd);
assert.match(poRoutes, /postgres\.readOrdersByIds\(linkedOrderIds\)/, "PO detail must batch linked-order reads");
assert.doesNotMatch(poRoutes, /stateDb = await withOperationalSummary/, "PO mutations must not rebuild global operational state");
assert.doesNotMatch(poRoutes, /state: publicState\(stateDb/, "PO mutations must not serialize global state");

const listStart = database.indexOf("async function listPurchaseOrders(");
const listEnd = database.indexOf("async function readPurchaseOrdersByIds(", listStart);
assert.ok(listStart >= 0 && listEnd > listStart, "purchase-order database list must exist");
const list = database.slice(listStart, listEnd);
assert.match(list, /options\.statuses/, "PO lists must support an included status set");
assert.match(list, /options\.excludeStatuses/, "PO lists must support an excluded status set");
assert.match(list, /options\.query/, "PO lists must support a global PO search query");
assert.match(list, /search_line\.raw->>'orderNumber'/, "global PO search must include linked order numbers");
assert.match(list, /regexp_replace\(lower\(coalesce\(po_number/, "PO number search must ignore punctuation differences");
assert.match(list, /offset \$\$\{offsetParameter\}/, "PO lists must retain bounded paging support");

const openRequirementOrdersStart = database.indexOf("async function readOpenPurchaseRequirementOrders(");
const openRequirementOrdersEnd = database.indexOf("async function readOrdersByFulfillmentRouteIds(", openRequirementOrdersStart);
assert.ok(openRequirementOrdersStart >= 0 && openRequirementOrdersEnd > openRequirementOrdersStart, "open purchase-requirement order query must exist");
const openRequirementOrders = database.slice(openRequirementOrdersStart, openRequirementOrdersEnd);
assert.match(openRequirementOrders, /with nonterminal_orders as materialized/, "purchase requirements must filter durable order status before reading large order JSON");
assert.match(openRequirementOrders, /not \(lower\(coalesce\(status, ''\)\) = any\(\$2::text\[\]\)\)/, "terminal order statuses must be removed before requirement hydration");
assert.doesNotMatch(openRequirementOrders, /raw->>'operationalStatus'/, "the initial requirement query must not decompress every candidate order to inspect workflow status");

assert.match(purchasing, /loadHistoryScope/, "the React purchasing workspace must lazy-load history tabs");
assert.match(purchasing, /PURCHASING_PAGE_SIZE = 25/, "every purchasing tab must default to 25 visible records");
assert.match(purchasing, /new URLSearchParams\(\{ scope, page: String\(page\), pageSize: String\(PURCHASING_PAGE_SIZE\) \}\)/, "history tabs must fetch only the requested 25-row page");
assert.match(purchasing, /Page \{numberLabel\(currentPage\)\} of \{numberLabel\(currentTabPages\)\}/, "purchase-order tabs must expose page navigation");
assert.doesNotMatch(purchasing, /loadRemainingPurchaseOrderPages/, "the React workspace must not block first paint on serial active-PO page hydration");
assert.match(purchasing, /writeWorkspaceCache\("purchasing:work", activeResult\)/, "the memory cache must store only the active PO workspace");
assert.match(purchasing, /api\/purchase-orders\/reference-data/, "purchasing must use compact PO reference data instead of loading global state");
assert.doesNotMatch(purchasing, /api<LiteState>\("\/api\/state\?lite=1"\)/, "purchasing must not load global lite state for PO references");
assert.match(purchasing, /historyLoadingScope === "canceled"/, "large canceled history loads must show progress");
assert.match(purchasing, /purchasingTabs = new Set\([^\n]+"rejected"/, "the rejected PO tab must remain reachable");
assert.match(purchasing, /api\/purchasing\/purchase-order-search/, "the main purchasing search must query every PO queue");
assert.match(purchasing, /Find SKU on any PO/, "the global PO search must clearly support SKU lookup");
assert.match(purchasing, /purchaseOrderMatchingLines\(po, query\)/, "global PO results must identify the matching SKU lines");
assert.match(purchasing, /Ordered \{numberLabel\(ordered\)\}.*Received \{numberLabel\(received\)\}.*Open \{numberLabel\(open\)\}/, "SKU matches must show ordered, received, and open quantities");
assert.match(purchasing, /CatalogImage src=\{purchaseOrderLineImage\(line\)\}/, "SKU search results must show product images");
assert.match(purchaseOrderDetail, /sm:!max-w-\[96rem\]/, "the PO edit dialog must use the wide desktop layout");

console.log("Purchasing workspace performance checks passed.");
