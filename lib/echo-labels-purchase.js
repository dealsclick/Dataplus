const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const clean = value => String(value ?? '').trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PACKAGES = new Set('BAG BOXES BUNDLES CANS CARTONS CASE CRATE DRUMS EA FIBERDRUMS FLATRACK KEGS OTHER PAILS PALLETS PIECES REELS ROLLS TOTE TUBES'.split(' '));
const dateForEcho = date => `${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(0, 4)}`;
function bolReference(id) {
  if (!/^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) throw fail('A durable freight purchase reference is required.');
  return `DP-${id}`;
}
function accessorials(freight, origin = false) {
  return origin ? [...(freight.originResidential ? ['RESIDENTIALPICKUP'] : []), ...(freight.originLiftgate ? ['LIFTGATEREQUIRED'] : [])] : [...(freight.residential ? ['RESIDENTIALDELIVERY'] : []), ...(freight.deliveryLiftgate ? ['LIFTGATEREQUIRED'] : [])];
}
function bookingBlock(shipment) {
  const f = shipment.freight;
  if (!f) return 'Enter freight details before booking.';
  if (!shipment.from.phone || !shipment.to.phone) return 'Enter pickup and delivery contact phone numbers, then refresh rates to book freight.';
  if (!clean(f.description) || !clean(f.nmfcNumber)) return 'Enter the freight description and NMFC item number, then refresh rates to book.';
  if (!PACKAGES.has(f.packageType) || !Number.isInteger(f.packageQuantity) || f.packageQuantity < 1 || f.packageQuantity > 10000) return 'Choose the freight packaging and total package quantity, then refresh rates.';
  if (!DATE.test(f.deliveryDate || '') || !Number.isFinite(Date.parse(f.deliveryDate)) || new Date(f.deliveryDate + 'T12:00:00Z').toISOString().slice(0, 10) !== f.deliveryDate || f.deliveryDate < shipment.shipDate) return 'Choose a delivery availability date on or after pickup, then refresh rates.';
  for (const stop of ['pickup', 'delivery']) if (!TIME.test(f[`${stop}Start`] || '') || !TIME.test(f[`${stop}End`] || '') || f[`${stop}Start`] >= f[`${stop}End`]) return 'Enter valid pickup and delivery availability windows, then refresh rates.';
  for (const [kind, address] of [['pickup', shipment.from], ['delivery', shipment.to]]) {
    if (address.line1.length > 55 || address.line2.length > 55 || address.city.length > 30 || address.name.length > 50 || address.company.length > 60) return `Shorten the ${kind} contact/address to Echo's field limits, then refresh rates.`;
  }
  return '';
}
function accessorialBlock(rate, freight) {
  const returned = (rate.Accessorials || []).map(a => clean(a.Type).toUpperCase());
  for (const [required, terms] of [[freight.originLiftgate, ['LIFTGATE', 'PICKUP']], [freight.deliveryLiftgate, ['LIFTGATE', 'DELIVERY']], [freight.originResidential, ['RESIDENTIAL', 'PICKUP']], [freight.residential, ['RESIDENTIAL', 'DELIVERY']]]) {
    if (required && !returned.some(type => terms.every(term => type.includes(term)))) return 'This carrier did not confirm every requested residential/liftgate service. Choose a carrier that includes those services.';
  }
  return '';
}
function ltlPayload(shipment, parcel, rate, purchaseId) {
  const block = bookingBlock(shipment); if (block) throw fail(block);
  if (!/^[A-Z0-9]{2,8}$/i.test(rate.carrierScac || '')) throw fail('Echo did not return a valid carrier SCAC. Refresh rates.');
  const f = shipment.freight, reference = bolReference(purchaseId);
  function stop(address, origin) {
    return { LocationType: (origin ? f.originResidential : f.residential) ? 'RESIDENTIAL' : 'BUSINESS', LocationName: address.company || address.name, AddressLine1: address.line1, AddressLine2: address.line2, City: address.city, StateProvince: address.state, PostalCode: address.postalCode, CountryCode: address.country, ContactName: address.name, ContactPhone: address.phone, AppointmentDate: dateForEcho(origin ? shipment.shipDate : f.deliveryDate), AppointmentStart: origin ? f.pickupStart : f.deliveryStart, AppointmentEnd: origin ? f.pickupEnd : f.deliveryEnd, Accessorials: accessorials(f, origin), ...(origin ? { BolNumber: reference } : {}) };
  }
  return { Origin: stop(shipment.from, true), Destination: stop(shipment.to, false), PalletQuantity: f.pallets, UnitOfWeight: 'LB', CarrierSCAC: rate.carrierScac, ...(rate.carrierGuarantee ? { CarrierGuarantee: rate.carrierGuarantee } : {}), ...(rate.carrierQuoteId ? { QuoteId: rate.carrierQuoteId } : {}), BolNumber: reference,
    Items: [{ Description: f.description, NmfcClass: f.class, NmfcNumber: f.nmfcNumber, Weight: Math.ceil(parcel.weight), PackageType: f.packageType, PackageQuantity: f.packageQuantity, HandlingUnitType: 'PALLETS', HandlingUnitQuantity: f.pallets, HazardousMaterial: false }], ...(shipment.reference ? { CustomerNotes: shipment.reference } : {}) };
}
function normalizedEchoShipment(remote, record) {
  const id = clean(remote.ShipmentId);
  if (!/^\d{1,20}$/.test(id)) throw fail('Echo did not confirm a shipment ID. Recover the existing booking before trying another.', 502);
  const total = Number(remote.TotalCost);
  return { tracking_number: clean(remote.ProNumber), shipment_identification_number: id, booked_at: record?.createdAt || new Date().toISOString(), document_name: 'Bill of lading', message: 'Freight booking submitted to Echo. Open the bill of lading to print when it is available.', ...(remote.TotalCost != null && Number.isFinite(total) && total > 0 ? { total_charge: { value: total, unit: 'USD' } } : {}) };
}
async function recoverEchoShipment(api, credentials, record) {
  const reference = bolReference(record.id);
  let id = record.carrierShipmentId;
  if (!id) {
    const found = await api.findShipments({ BolNumber: reference }, credentials);
    const rows = found.ShipmentsSummary || [];
    if (rows.length !== 1) throw fail('Echo has not uniquely confirmed this BOL reference. Review the existing attempt with Echo before booking again.', 409);
    id = clean(rows[0].ShipmentId);
  }
  const shipment = await api.getShipment(id, credentials);
  if (shipment.BolNumber !== reference || shipment.ShipmentMode !== 'LTL') throw fail('The Echo shipment does not match this saved freight booking. Review it with Echo.', 409);
  const stops = shipment.Stops || [];
  for (const [type, expected] of [['PICK', record.shipment.from], ['DROP', record.shipment.to]]) {
    const stop = stops.find(s => s.StopType === type);
    if (!stop || clean(stop.PostalCode).slice(0, 5) !== expected.postalCode.slice(0, 5) || clean(stop.StateProvince).toUpperCase() !== expected.state) throw fail('Echo returned different freight pickup/delivery details. Review the existing shipment.', 409);
  }
  return normalizedEchoShipment(shipment, record);
}
async function echoBOL(api, credentials, record) {
  const id = record.carrierShipmentId;
  if (!/^\d{1,20}$/.test(id || '')) throw fail('Recover the existing Echo shipment before retrieving its bill of lading.', 409);
  const result = await api.shipmentDocuments(id, credentials);
  const doc = (result.Documents || []).find(row => clean(row.Type).toUpperCase() === 'BOL');
  if (!doc) throw fail('Echo is still preparing the bill of lading. Open it again shortly; do not book another shipment.', 409);
  // Ignore Href from the API. Download only through Echo's fixed official document endpoint.
  return api.shipmentDocument(id, 'BOL', 'pdf', credentials);
}
module.exports = { bolReference, dateForEcho, accessorials, accessorialBlock, bookingBlock, ltlPayload, normalizedEchoShipment, recoverEchoShipment, echoBOL };
