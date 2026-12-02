const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalTrackingValue, trackingLookupCandidates } = require('../lib/tracking-barcode');
const { findReturnReceipts } = require('../lib/return-receiving-lookup');

assert(trackingLookupCandidates(']C11Z999AA10123456784').includes('1Z999AA10123456784'));
assert(trackingLookupCandidates('4209801994055118901234567890').includes('94055118901234567890'));
assert(trackingLookupCandidates('(00) 123456789012345678').includes('123456789012345678'));
assert(trackingLookupCandidates('ABCD').includes('ABCD'));
assert(trackingLookupCandidates('JJD000225478000123456').includes('JJD000225478000123456'));
assert(trackingLookupCandidates(']C1SPXBDL011972610090001070').includes('SPXBDL011972610090001070'));
const speedXWarehouseLabel = 'SPXRIC011972611240042687';
const gofoWarehouseLabel = 'GFUS01085514514306';
const laserShipWarehouseLabel = '1LSD96I00100GVQ';
const laserShipPrefixLabels = ['D12345678901234', 'LS123456789012', 'LX123456789012', 'BN123456789012'];
const uniUniWarehouseLabel = 'UUS6BW7070205227853';
const vehoWarehouseLabel = '062D7499D8F812BF3';
assert.equal(canonicalTrackingValue(`]C1${speedXWarehouseLabel}`), speedXWarehouseLabel);
assert(trackingLookupCandidates(`]C1${speedXWarehouseLabel}`).includes(speedXWarehouseLabel));
assert.equal(canonicalTrackingValue(`]C1${gofoWarehouseLabel}`), gofoWarehouseLabel);
assert(trackingLookupCandidates(`]C1${gofoWarehouseLabel}`).includes(gofoWarehouseLabel));
assert.equal(canonicalTrackingValue(`]C1${laserShipWarehouseLabel}`), laserShipWarehouseLabel);
assert(trackingLookupCandidates(`]C1${laserShipWarehouseLabel}`).includes(laserShipWarehouseLabel));
for (const label of laserShipPrefixLabels) {
  assert.equal(canonicalTrackingValue(`]C1${label}`), label);
  assert(trackingLookupCandidates(`]C1${label}`).includes(label));
}
assert.equal(canonicalTrackingValue(`]C1${uniUniWarehouseLabel}`), uniUniWarehouseLabel);
assert(trackingLookupCandidates(`]C1${uniUniWarehouseLabel}`).includes(uniUniWarehouseLabel));
assert.equal(canonicalTrackingValue(`]C1${vehoWarehouseLabel}`), vehoWarehouseLabel.toUpperCase());
assert(trackingLookupCandidates(`]C1${vehoWarehouseLabel}`).includes(vehoWarehouseLabel.toUpperCase()));
const supportedCarrierScannerValues = [
  '1Z999AA10123456784',
  'T1234567890',
  '9400111899223856928499',
  '123456789012',
  'JD014600006281234567',
  'C12345678901234',
  laserShipWarehouseLabel,
  'TBA123456789012',
  speedXWarehouseLabel,
  gofoWarehouseLabel,
  'SWX523010000247149463',
  uniUniWarehouseLabel,
  vehoWarehouseLabel,
];
for (const tracking of supportedCarrierScannerValues) {
  assert.equal(canonicalTrackingValue(`]C1${tracking}`), tracking, `${tracking} must survive native Code 128 normalization`);
  assert(trackingLookupCandidates(`]C1${tracking}`).includes(tracking), `${tracking} must remain an order-match candidate`);
}
assert(trackingLookupCandidates('https://www.ups.com/track?tracknum=1Z999AA10123456784').includes('1Z999AA10123456784'));
assert(trackingLookupCandidates('https://carrier.test/track/94055118901234567890').includes('94055118901234567890'));
assert.equal(canonicalTrackingValue(']C11Z999AA10123456784'), '1Z999AA10123456784');
assert.equal(canonicalTrackingValue('4209801994055118901234567890'), '94055118901234567890');
assert.equal(canonicalTrackingValue('4201234567899405511890123456789012'), '9405511890123456789012');
assert.equal(canonicalTrackingValue('(00) 123456789012345678'), '123456789012345678');
assert.equal(canonicalTrackingValue('https://www.ups.com/track?tracknum=1Z999AA10123456784'), '1Z999AA10123456784');

// USPS Ground Advantage label reported from the G47 warehouse scanner.
const uspsGroundAdvantage = '9234690425897800547776';
assert.equal(canonicalTrackingValue('9234 6904 2589 7800 5477 76'), uspsGroundAdvantage);
assert(trackingLookupCandidates('9234 6904 2589 7800 5477 76').includes(uspsGroundAdvantage));

// Walmart FedEx Ground return labels print a 12-digit TRK# while the bottom
// barcode carries a 34-digit routing value. Both real label shapes must resolve
// to the printed tracking number, including a structured scanner payload.
const fedexReturnOne = '9632013760000000000000528864433447';
const fedexReturnTwo = '8622013700000000000000797998753958';
const fedexReturnLiveScan = '9632013760211031021200528867080771';
const fedexWarehouseLabel = '9622085030000000000000385583760002';
assert.equal(canonicalTrackingValue(fedexReturnOne), '528864433447');
assert.equal(canonicalTrackingValue(fedexReturnTwo), '797998753958');
assert(trackingLookupCandidates(fedexReturnOne).includes('528864433447'));
assert(trackingLookupCandidates(fedexReturnTwo).includes('797998753958'));
assert.equal(canonicalTrackingValue(fedexReturnLiveScan), '528867080771');
assert.equal(canonicalTrackingValue(`]C1${fedexWarehouseLabel}`), '385583760002');
assert(trackingLookupCandidates(`]C1${fedexWarehouseLabel}`).includes('385583760002'));
assert.deepEqual(trackingLookupCandidates(fedexReturnLiveScan), [fedexReturnLiveScan, '528867080771']);
assert(trackingLookupCandidates(`\u001eFDX\u001d${fedexReturnOne}\u001dRMA173225136766794525`).includes('528864433447'));

const returns = [
  { id: 'ret-1', returnNumber: 'RMA-1', returnTracking: [{ trackingNumber: '94055118901234567890' }] },
  { id: 'ret-2', returnNumber: 'RMA-2', returnLabel: { trackingNumber: '1Z999AA10123456784' } },
  { id: 'ret-3', returnNumber: 'RMA-3', returnLabel: { trackingNumber: '528864433447' } },
];
assert.deepEqual(findReturnReceipts(returns, '4209801994055118901234567890').map(row => row.id), ['ret-1']);
assert.deepEqual(findReturnReceipts(returns, ']C11Z999AA10123456784').map(row => row.id), ['ret-2']);
assert.deepEqual(findReturnReceipts(returns, 'RMA-1').map(row => row.id), ['ret-1']);
assert.deepEqual(findReturnReceipts(returns, fedexReturnOne).map(row => row.id), ['ret-3']);

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
assert.match(serverSource, /parts\[2\] !== "tracking-lookup"[\s\S]*readOrderByKey\(parts\[2\]\)/, 'tracking lookup must bypass the generic order-detail route');
assert.match(serverSource, /url\.pathname === "\/api\/orders\/tracking-lookup"[\s\S]*readOrdersByTrackingCandidates\(candidates/, 'tracking lookup must resolve normalized candidates through the relational tracking index');
const dbSource = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
assert.match(dbSource, /readOrdersByTrackingCandidates[\s\S]*raw_matches[\s\S]*raw->'shipments'[\s\S]*raw->'fulfillments'[\s\S]*raw->'shippingFulfillments'/, 'tracking lookup must fall back to recent nested shipment data when a legacy tracking row was not indexed');
assert.match(serverSource, /normalizedTracking: canonicalTrackingValue\(query\)/, 'tracking lookup must display the printed carrier number for composite barcodes');
assert.match(serverSource, /Promise\.all\([\s\S]*readOrdersByTrackingCandidates\(candidates[\s\S]*findReturnsForReceiving\(canonicalTrackingValue\(query\)[\s\S]*exactOnly: true/, 'tracking lookup must query orders and returns once in parallel');
assert.doesNotMatch(serverSource, /for \(const candidate of candidates\)[\s\S]*findReturnsForReceiving\(candidate/, 'tracking lookup must not repeat the return query for every barcode suffix');
assert.match(serverSource, /enrichReturnItemCatalogImages\(await enrichReturnVendorEligibility\(rawReturnMatches\)\)/, 'tracking lookup must include vendor eligibility and catalog images for matched return SKUs');
const trackingLookupSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'tracking-camera-lookup.tsx'), 'utf8');
for (const label of ['Channel RMA', 'DataPlus order', 'Channel order']) assert.match(trackingLookupSource, new RegExp(label), `tracking result must show ${label}`);
assert.match(trackingLookupSource, /returnCustomer\(record\)[\s\S]*returnLocation\(record\)[\s\S]*returnLineItems\(record\)/, 'tracking result must show customer, location and return items');
const returnReceivingSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'return-receiving.tsx'), 'utf8');
assert.match(returnReceivingSource, /TrackingCameraLookup[\s\S]*scope="all"/, 'return receiving must scan return tracking across linked returns and orders');
assert.doesNotMatch(returnReceivingSource, /BrowserMultiFormatReader|decodeFromConstraints/, 'return receiving must not create a separate camera scanner');
const returnsWorkspaceSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'returns-workspace.tsx'), 'utf8');
assert.match(returnsWorkspaceSource, /TrackingCameraLookup scope="all" label="Scan tracking"/, 'the main returns toolbar must expose tracking scans for both returns and linked orders');
const trackingCameraSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'tracking-camera-lookup.tsx'), 'utf8');
assert.match(trackingCameraSource, /scanType: "tracking"/, 'return tracking scans must use carrier-aware barcode selection');
console.log('tracking barcode lookup tests passed');
