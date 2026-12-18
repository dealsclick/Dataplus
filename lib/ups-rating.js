const crypto = require("crypto");

let tokenCache = { key: "", accessToken: "", expiresAt: 0 };

const US_STATE_CODES = new Map(Object.entries({
  ALABAMA: "AL", ALASKA: "AK", ARIZONA: "AZ", ARKANSAS: "AR", CALIFORNIA: "CA", COLORADO: "CO",
  CONNECTICUT: "CT", DELAWARE: "DE", FLORIDA: "FL", GEORGIA: "GA", HAWAII: "HI", IDAHO: "ID",
  ILLINOIS: "IL", INDIANA: "IN", IOWA: "IA", KANSAS: "KS", KENTUCKY: "KY", LOUISIANA: "LA",
  MAINE: "ME", MARYLAND: "MD", MASSACHUSETTS: "MA", MICHIGAN: "MI", MINNESOTA: "MN",
  MISSISSIPPI: "MS", MISSOURI: "MO", MONTANA: "MT", NEBRASKA: "NE", NEVADA: "NV",
  "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ", "NEW MEXICO": "NM", "NEW YORK": "NY",
  "NORTH CAROLINA": "NC", "NORTH DAKOTA": "ND", OHIO: "OH", OKLAHOMA: "OK", OREGON: "OR",
  PENNSYLVANIA: "PA", "RHODE ISLAND": "RI", "SOUTH CAROLINA": "SC", "SOUTH DAKOTA": "SD",
  TENNESSEE: "TN", TEXAS: "TX", UTAH: "UT", VERMONT: "VT", VIRGINIA: "VA", WASHINGTON: "WA",
  "WEST VIRGINIA": "WV", WISCONSIN: "WI", WYOMING: "WY", "DISTRICT OF COLUMBIA": "DC",
  "PUERTO RICO": "PR", GUAM: "GU", "AMERICAN SAMOA": "AS", "NORTHERN MARIANA ISLANDS": "MP",
  "U.S. VIRGIN ISLANDS": "VI", "US VIRGIN ISLANDS": "VI",
}));

const CA_PROVINCE_CODES = new Map(Object.entries({
  ALBERTA: "AB", "BRITISH COLUMBIA": "BC", MANITOBA: "MB", "NEW BRUNSWICK": "NB",
  "NEWFOUNDLAND AND LABRADOR": "NL", "NORTHWEST TERRITORIES": "NT", "NOVA SCOTIA": "NS",
  NUNAVUT: "NU", ONTARIO: "ON", "PRINCE EDWARD ISLAND": "PE", QUEBEC: "QC", SASKATCHEWAN: "SK",
  YUKON: "YT",
}));

function text(value) {
  return String(value ?? "").trim();
}

function countryCode(value) {
  const normalized = text(value || "US").toUpperCase().replaceAll(".", "");
  if (["US", "USA", "UNITED STATES", "UNITED STATES OF AMERICA"].includes(normalized)) return "US";
  if (["CA", "CAN", "CANADA"].includes(normalized)) return "CA";
  return normalized;
}

function stateProvinceCode(value, country) {
  const normalized = text(value).toUpperCase().replace(/\s+/g, " ");
  if (!normalized) return "";
  const normalizedCountry = countryCode(country);
  if (normalizedCountry === "US") return US_STATE_CODES.get(normalized) || normalized;
  if (normalizedCountry === "CA") return CA_PROVINCE_CODES.get(normalized) || normalized;
  return normalized;
}

function config(env = process.env, runtime = {}) {
  const runtimeEnvironment = text(runtime.environment).toLowerCase();
  const test = runtimeEnvironment ? runtimeEnvironment === "test" : ["1", "true", "yes"].includes(text(env.UPS_TEST_MODE).toLowerCase());
  const clientId = text(runtime.clientId || env[test ? "UPS_TEST_CLIENT_ID" : "UPS_CLIENT_ID"] || env.UPS_CLIENT_ID);
  const clientSecret = text(runtime.clientSecret || env[test ? "UPS_TEST_CLIENT_SECRET" : "UPS_CLIENT_SECRET"] || env.UPS_CLIENT_SECRET);
  const accountNumber = text(runtime.accountNumber || env[test ? "UPS_TEST_ACCOUNT_NUMBER" : "UPS_ACCOUNT_NUMBER"] || env[test ? "UPS_TEST_SHIPPER_NUMBER" : "UPS_SHIPPER_NUMBER"] || env.UPS_ACCOUNT_NUMBER || env.UPS_SHIPPER_NUMBER);
  const enabled = !["0", "false", "no"].includes(text(env.UPS_RATING_ENABLED || "true").toLowerCase());
  return {
    enabled,
    configured: Boolean(enabled && clientId && clientSecret && accountNumber),
    clientId,
    clientSecret,
    accountNumber,
    baseUrl: test ? "https://wwwcie.ups.com" : "https://onlinetools.ups.com",
    environment: test ? "test" : "production",
  };
}

function publicStatus(env = process.env, runtime = {}) {
  const settings = config(env, runtime);
  return {
    enabled: settings.enabled,
    configured: settings.configured,
    environment: settings.environment,
    accountEnding: settings.accountNumber ? settings.accountNumber.slice(-4) : "",
    message: settings.configured
      ? "Direct UPS rating, label purchase, and tracking are configured."
      : "Add UPS credentials in System Settings > Fulfillment to enable direct UPS rates and tracking.",
  };
}

async function readJson(response) {
  const body = await response.text();
  if (!body) return {};
  try { return JSON.parse(body); }
  catch { return { raw: body.slice(0, 2000) }; }
}

function credentialKey(settings) {
  return crypto.createHash("sha256").update(JSON.stringify([settings.environment, settings.clientId, settings.clientSecret, settings.accountNumber])).digest("hex");
}

async function fetchAccessToken(settings) {
  const response = await fetch(`${settings.baseUrl}/security/v1/oauth/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${settings.clientId}:${settings.clientSecret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
      "x-merchant-id": settings.accountNumber,
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await readJson(response);
  if (!response.ok || !payload.access_token) {
    throw new Error(`UPS OAuth failed (${response.status}): ${text(payload.response?.errors?.[0]?.message || payload.error_description || payload.error || "No access token returned.")}`);
  }
  return payload;
}

async function accessToken(settings, { force = false } = {}) {
  const key = credentialKey(settings);
  if (!force && tokenCache.key === key && tokenCache.accessToken && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.accessToken;
  const payload = await fetchAccessToken(settings);
  tokenCache = {
    key,
    accessToken: payload.access_token,
    expiresAt: Date.now() + Math.max(300, Number(payload.expires_in || 3600)) * 1000,
  };
  return tokenCache.accessToken;
}

async function verifyCredentials(runtime = {}, env = process.env) {
  const settings = config(env, runtime);
  if (!settings.configured) throw new Error("UPS Client ID, Client Secret, and billing account number are required.");
  const payload = await fetchAccessToken(settings);
  tokenCache = {
    key: credentialKey(settings),
    accessToken: payload.access_token,
    expiresAt: Date.now() + Math.max(300, Number(payload.expires_in || 3600)) * 1000,
  };
  return {
    environment: settings.environment,
    expiresIn: Math.max(0, Number(payload.expires_in || 0) || 0),
    scope: text(payload.scope),
    status: text(payload.status || "approved"),
  };
}

function upsAddress(address = {}) {
  const country = countryCode(address.country || address.country_code || "US");
  const lines = [text(address.line1), text(address.line2)].filter(Boolean);
  const city = text(address.city || address.town);
  const state = stateProvinceCode(address.state || address.county, country);
  const postalCode = text(address.postalCode || address.postcode);
  return {
    ...(lines.length ? { AddressLine: lines } : {}),
    ...(city ? { City: city } : {}),
    ...(state ? { StateProvinceCode: state } : {}),
    ...(postalCode ? { PostalCode: postalCode } : {}),
    CountryCode: country,
  };
}

function normalizedPostalCode(value, country = "US") {
  const postalCode = text(value).toUpperCase();
  if (!postalCode) return "";
  if (["US", "PR"].includes(countryCode(country))) {
    const match = postalCode.match(/^\d{5}/);
    return match?.[0] || "";
  }
  return postalCode;
}

function addressValidationCandidates(payload = {}) {
  const response = payload.XAVResponse || payload.xavResponse || {};
  const rawCandidates = Array.isArray(response.Candidate)
    ? response.Candidate
    : response.Candidate ? [response.Candidate] : [];
  const candidates = [];
  const seen = new Set();
  for (const rawCandidate of rawCandidates) {
    const address = rawCandidate?.AddressKeyFormat || rawCandidate?.addressKeyFormat || rawCandidate || {};
    const country = countryCode(address.CountryCode || address.countryCode || "US");
    const postalCode = normalizedPostalCode(address.PostcodePrimaryLow || address.postcodePrimaryLow, country);
    if (!postalCode) continue;
    const key = `${country}:${postalCode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({
      postalCode,
      country,
      city: text(address.PoliticalDivision2 || address.politicalDivision2),
      state: stateProvinceCode(address.PoliticalDivision1 || address.politicalDivision1, country),
      region: text(address.Region || address.region),
    });
  }
  return candidates;
}

function selectPostalCandidate(candidates = [], selectionKey = "") {
  if (!candidates.length) return null;
  const stableCandidates = [...candidates].sort((left, right) => `${left.country}:${left.postalCode}`.localeCompare(`${right.country}:${right.postalCode}`));
  if (stableCandidates.length === 1) return stableCandidates[0];
  const digest = crypto.createHash("sha256").update(`${text(selectionKey)}|${stableCandidates.map((candidate) => `${candidate.country}:${candidate.postalCode}`).join("|")}`).digest();
  return stableCandidates[digest.readUInt32BE(0) % stableCandidates.length];
}

async function suggestPostalCodes(input = {}, env = process.env, runtime = {}, options = {}) {
  const settings = config(env, runtime);
  if (!settings.configured) throw new Error("UPS credentials are not configured for postal-code lookup.");
  const country = countryCode(input.country || "US");
  const city = text(input.city || input.town);
  const state = stateProvinceCode(input.state || input.county, country);
  if (!["US", "PR"].includes(country)) throw new Error("UPS regional ZIP lookup supports U.S. and Puerto Rico destinations only.");
  if (!city || !state) throw new Error("UPS postal-code lookup requires a destination city and state.");
  const maximumCandidates = Math.max(1, Math.min(50, Number(options.maximumCandidates || 50) || 50));
  const transactionId = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
  const token = await accessToken(settings);
  const response = await fetch(`${settings.baseUrl}/api/addressvalidation/v2/1?regionalrequestindicator=True&maximumcandidatelistsize=${maximumCandidates}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json",
      transId: transactionId,
      transactionSrc: "DataPlus",
    },
    body: JSON.stringify({
      XAVRequest: {
        AddressKeyFormat: {
          PoliticalDivision2: city,
          PoliticalDivision1: state,
          CountryCode: country,
        },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await readJson(response);
  if (!response.ok) {
    const errors = payload.response?.errors || payload.Response?.ResponseStatus || payload.XAVResponse?.Response?.Alert || [];
    const rows = Array.isArray(errors) ? errors : [errors];
    const message = rows.map((error) => error?.message || error?.Message || error?.Description || error?.description || error?.code || error?.Code).filter(Boolean).join("; ");
    throw new Error(`UPS Address Validation API failed (${response.status}): ${message || "Unknown UPS error."}`);
  }
  const candidates = addressValidationCandidates(payload);
  const selected = selectPostalCandidate(candidates, options.selectionKey || `${city}:${state}:${country}`);
  return {
    transactionId,
    candidates,
    selected,
    candidateCount: candidates.length,
    ambiguous: candidates.length > 1,
  };
}


// Keep street candidates separate even when they share a ZIP. Regional ZIP
// selection above intentionally collapses ZIPs and is not street verification.
function streetAddressCandidates(payload = {}) {
  const response = payload.XAVResponse || {}, seen = new Set();
  if (Object.hasOwn(response, 'NoCandidatesIndicator')) return [];
  const candidates = [];
  for (const row of list(response.Candidate)) {
    const a = row.AddressKeyFormat || {}, lines = list(a.AddressLine).map(text).filter(Boolean);
    const zip = text(a.PostcodePrimaryLow), plus4 = text(a.PostcodeExtendedLow);
    const candidate = { line1: lines[0] || '', line2: lines.slice(1).join(', '), city: text(a.PoliticalDivision2), state: stateProvinceCode(a.PoliticalDivision1, a.CountryCode || 'US'), postalCode: [zip, plus4].filter(Boolean).join('-'), country: countryCode(a.CountryCode || 'US') };
    if (!candidate.line1 || !candidate.city || !candidate.state || !/^\d{5}(?:-\d{4})?$/.test(candidate.postalCode)) continue;
    const key = JSON.stringify(candidate).toUpperCase();
    if (!seen.has(key)) { seen.add(key); candidates.push(candidate); }
  }
  return candidates;
}

async function addressValidationRequest(input, regional, env, runtime) {
  const settings = config(env, runtime);
  if (!settings.configured) throw new Error('UPS address validation is not connected.');
  const country = countryCode(input.country || 'US'), state = stateProvinceCode(input.state, country);
  const postal = text(input.postalCode), zip = postal.match(/^\d{5}(?:-\d{4})?$/)?.[0] || '';
  if (country !== 'US') throw new Error('This address lookup supports domestic US addresses.');
  if (regional ? !zip : !text(input.line1) || !(zip || (text(input.city) && state))) throw new Error(regional ? 'Enter a valid five-digit ZIP Code.' : 'Enter a street address and ZIP, or city and state.');
  const address = { CountryCode: country, ...(zip ? { PostcodePrimaryLow: zip.slice(0, 5), ...(zip.length > 5 ? { PostcodeExtendedLow: zip.slice(6) } : {}) } : {}), ...(!regional && text(input.city) ? { PoliticalDivision2: text(input.city) } : {}), ...(!regional && state ? { PoliticalDivision1: state } : {}), ...(!regional ? { AddressLine: [text(input.line1), text(input.line2)].filter(Boolean) } : {}) };
  const token = await accessToken(settings);
  const response = await fetch(settings.baseUrl + '/api/addressvalidation/v2/1?regionalrequestindicator=' + (regional ? 'True' : 'False') + '&maximumcandidatelistsize=10', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json', transId: crypto.randomUUID().replaceAll('-', ''), transactionSrc: 'DataPlus' },
    body: JSON.stringify({ XAVRequest: { AddressKeyFormat: address } })
  });
  const payload = await readJson(response);
  if (!response.ok || String(payload.XAVResponse?.Response?.ResponseStatus?.Code || '1') === '0') {
    const errors = list(payload.response?.errors || payload.XAVResponse?.Response?.Alert);
    const detail = errors.map(e => text(e.message || e.Description || e.code)).filter(Boolean).join('; ').slice(0, 400);
    throw new Error('UPS address validation failed (' + response.status + ')' + (detail ? ': ' + detail : '. Check Address Validation API access in the UPS connection.'));
  }
  const result = payload.XAVResponse || {};
  return { candidates: Object.hasOwn(result, 'NoCandidatesIndicator') ? [] : regional ? addressValidationCandidates(payload).filter(a => a.postalCode === zip.slice(0, 5)) : streetAddressCandidates(payload), valid: Object.hasOwn(result, 'ValidAddressIndicator'), ambiguous: Object.hasOwn(result, 'AmbiguousAddressIndicator') };
}

function validateAddress(input = {}, env = process.env, runtime = {}) { return addressValidationRequest(input, false, env, runtime); }
function cityStateLookup(postalCode, env = process.env, runtime = {}) { return addressValidationRequest({ postalCode, country: 'US' }, true, env, runtime); }

function amountFromShipment(shipment = {}) {
  const negotiated = shipment.NegotiatedRateCharges?.TotalCharge || shipment.NegotiatedRateCharges?.TotalCharges;
  const total = negotiated || shipment.TotalCharges || shipment.TotalCharge;
  const amount = Number(total?.MonetaryValue ?? total?.monetaryValue ?? 0);
  return {
    amount: Number.isFinite(amount) ? amount : 0,
    currency: text(total?.CurrencyCode || total?.currencyCode || "USD"),
    negotiated: Boolean(negotiated),
  };
}

function serviceLabel(code) {
  return ({
    "01": "UPS Next Day Air",
    "02": "UPS 2nd Day Air",
    "03": "UPS Ground",
    "07": "UPS Worldwide Express",
    "08": "UPS Worldwide Expedited",
    "11": "UPS Standard",
    "12": "UPS 3 Day Select",
    "13": "UPS Next Day Air Saver",
    "14": "UPS Next Day Air Early",
    "54": "UPS Worldwide Express Plus",
    "59": "UPS 2nd Day Air A.M.",
    "65": "UPS Worldwide Saver",
  })[text(code)] || `UPS service ${text(code) || "unknown"}`;
}

function phoneNumber(value) {
  const digits = text(value).replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-15) : "";
}

function shipmentCharge(results = {}) {
  const negotiated = results.NegotiatedRateCharges?.TotalCharge || results.NegotiatedRateCharges?.TotalCharges;
  const total = negotiated || results.ShipmentCharges?.TotalCharges || results.ShipmentCharges?.TotalCharge || results.TotalCharges;
  const amount = Number(total?.MonetaryValue ?? total?.monetaryValue ?? 0);
  return {
    amount: Number.isFinite(amount) ? amount : 0,
    currency: text(total?.CurrencyCode || total?.currencyCode || "USD"),
  };
}

async function createShipment(input = {}, env = process.env, runtime = {}) {
  const settings = config(env, runtime);
  if (!settings.configured) throw new Error("UPS credentials are not configured for shipping labels.");
  const parcel = input.package || {};
  const from = input.from || {};
  const to = input.to || {};
  const fromPhone = phoneNumber(from.phone);
  const toPhone = phoneNumber(to.phone);
  const serviceCode = text(input.serviceCode);
  if (![parcel.weight, parcel.length, parcel.width, parcel.height].every((value) => Number(value) > 0)) throw new Error("UPS shipping requires positive package weight and dimensions.");
  if (![from.line1, from.city || from.town, from.state || from.county, from.postalCode || from.postcode, from.country || from.country_code].every(Boolean)) throw new Error("UPS shipping requires a complete ship-from address.");
  if (![to.line1, to.city || to.town, to.state || to.county, to.postalCode || to.postcode, to.country || to.country_code].every(Boolean)) throw new Error("UPS shipping requires a complete customer address.");
  if (!fromPhone) throw new Error("UPS shipping requires a valid company or warehouse phone number.");
  if (!toPhone) throw new Error("UPS shipping requires a valid customer phone number.");
  if (!serviceCode) throw new Error("Load a current UPS rate and choose a service before buying the label.");
  const transactionId = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
  const shipperName = text(from.company || from.name || input.sellerDisplayName || "DataPlus").slice(0, 35);
  const recipientName = text(to.name || to.company || "Customer").slice(0, 35);
  const reference = text(input.reference || "DataPlus order").replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 35);
  const payload = {
    ShipmentRequest: {
      Request: { RequestOption: "nonvalidate", TransactionReference: { CustomerContext: reference } },
      Shipment: {
        Description: text(input.description || `Order ${reference}`).slice(0, 50),
        Shipper: { Name: shipperName, AttentionName: shipperName, Phone: { Number: fromPhone }, ShipperNumber: settings.accountNumber, Address: upsAddress(from) },
        ShipFrom: { Name: shipperName, AttentionName: shipperName, Phone: { Number: fromPhone }, Address: upsAddress(from) },
        ShipTo: { Name: recipientName, AttentionName: recipientName, Phone: { Number: toPhone }, Address: { ...upsAddress(to), ...(input.residential === true ? { ResidentialAddressIndicator: "" } : {}) }, ...(input.residential === false ? {} : { Residential: "" }) },
        PaymentInformation: { ShipmentCharge: { Type: "01", BillShipper: { AccountNumber: settings.accountNumber } } },
        Service: { Code: serviceCode, Description: serviceLabel(serviceCode) },
        ShipmentRatingOptions: { NegotiatedRatesIndicator: "" },
        Package: {
          Description: "Package",
          Packaging: { Code: "02", Description: "Customer Supplied Package" },
          Dimensions: {
            UnitOfMeasurement: { Code: /^cm$/i.test(text(parcel.dimensionUnit)) ? "CM" : "IN" },
            Length: String(Number(parcel.length)), Width: String(Number(parcel.width)), Height: String(Number(parcel.height)),
          },
          PackageWeight: {
            UnitOfMeasurement: { Code: /^kg$/i.test(text(parcel.weightUnit)) ? "KGS" : "LBS" },
            Weight: String(Number(parcel.weight)),
          },
          ...(reference ? { ReferenceNumber: { Value: reference } } : {}),
        },
      },
      LabelSpecification: {
        LabelImageFormat: { Code: "GIF", Description: "GIF" },
        HTTPUserAgent: "DataPlus",
        LabelStockSize: { Height: "6", Width: "4" },
      },
    },
  };
  const token = await accessToken(settings);
  const response = await fetch(`${settings.baseUrl}/api/shipments/v2409/ship`, {
    method: "POST", redirect: "error",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json",
      transId: transactionId,
      transactionSrc: "DataPlus",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  const result = await readJson(response);
  if (!response.ok) {
    const errors = result.response?.errors || result.Response?.ResponseStatus || result.ShipmentResponse?.Response?.Alert || [];
    const message = list(errors).map((error) => error?.message || error?.Message || error?.Description || error?.description || error?.code || error?.Code).filter(Boolean).join("; ");
    throw new Error(`UPS Shipping API failed (${response.status}): ${message || "Unknown UPS error."}`);
  }
  const shipmentResults = result.ShipmentResponse?.ShipmentResults || result.shipmentResponse?.shipmentResults || {};
  const packageResults = list(shipmentResults.PackageResults || shipmentResults.packageResults)[0] || {};
  const label = packageResults.ShippingLabel || packageResults.shippingLabel || {};
  const graphicImage = text(label.GraphicImage || label.graphicImage);
  if (!graphicImage) throw new Error("UPS created the shipment but did not return a printable label image.");
  let content;
  try { content = Buffer.from(graphicImage.replace(/^data:[^;]+;base64,/, ""), "base64"); }
  catch { throw new Error("UPS returned a shipping label that could not be decoded."); }
  if (!content.length) throw new Error("UPS returned an empty shipping label.");
  const charge = shipmentCharge(shipmentResults);
  return {
    content,
    mimeType: "image/gif",
    format: "GIF",
    trackingNumber: text(packageResults.TrackingNumber || packageResults.trackingNumber),
    shipmentIdentificationNumber: text(shipmentResults.ShipmentIdentificationNumber || shipmentResults.shipmentIdentificationNumber),
    serviceCode,
    service: serviceLabel(serviceCode),
    amount: charge.amount,
    currency: charge.currency,
    transactionId,
    warnings: list(result.ShipmentResponse?.Response?.Alert).map((alert) => text(alert?.Description || alert?.description)).filter(Boolean),
  };
}

async function shopRates(input = {}, env = process.env, runtime = {}) {
  const settings = config(env, runtime);
  if (!settings.configured) return { rates: [], status: publicStatus(env, runtime) };
  const parcel = input.package || {};
  const parcels = Array.isArray(input.packages) && input.packages.length ? input.packages : [parcel];
  if (parcels.length > 10) throw new Error("UPS rate calculation supports up to 10 packed parcels.");
  const from = input.from || {};
  const to = input.to || {};
  const allowPostalOnlyDestination = input.allowPostalOnlyDestination === true;
  if (!parcels.every(p => [p.weight, p.length, p.width, p.height].every(value => Number.isFinite(Number(value)) && Number(value) > 0))) throw new Error("UPS rating requires positive package weight and dimensions.");
  if (![from.line1, from.city || from.town, from.state || from.county, from.postalCode || from.postcode, from.country || from.country_code].every(Boolean)) throw new Error("UPS rating requires a complete ship-from address.");
  const destinationReady = allowPostalOnlyDestination
    ? [to.postalCode || to.postcode, to.country || to.country_code].every(Boolean)
    : [to.line1, to.city || to.town, to.state || to.county, to.postalCode || to.postcode, to.country || to.country_code].every(Boolean);
  if (!destinationReady) throw new Error(allowPostalOnlyDestination ? "UPS rating requires a destination ZIP or postal code." : "UPS rating requires a complete destination address.");
  const transactionId = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
  const payload = {
    RateRequest: {
      Request: { RequestOption: "Shop", TransactionReference: { CustomerContext: text(input.reference || "DataPlus shipping dispute") } },
      Shipment: {
        Shipper: { Name: text(from.company || from.name || "DataPlus"), ShipperNumber: settings.accountNumber, Address: upsAddress(from) },
        ShipFrom: { Name: text(from.company || from.name || "DataPlus"), Address: upsAddress(from) },
        ShipTo: { Name: text(to.company || to.name || "Customer"), Address: { ...upsAddress(to), ...(input.residential === true ? { ResidentialAddressIndicator: "" } : {}) } },
        ShipmentRatingOptions: { NegotiatedRatesIndicator: "" },
        Package: parcels.map(parcel => ({
          PackagingType: { Code: "02", Description: text(parcel.type || "Package") },
          Dimensions: {
            UnitOfMeasurement: { Code: /^cm$/i.test(text(parcel.dimensionUnit)) ? "CM" : "IN" },
            Length: String(Number(parcel.length)), Width: String(Number(parcel.width)), Height: String(Number(parcel.height)),
          },
          PackageWeight: {
            UnitOfMeasurement: { Code: /^kg$/i.test(text(parcel.weightUnit)) ? "KGS" : "LBS" },
            Weight: String(Number(parcel.weight)),
          },
        })),
      },
    },
  };
  const token = await accessToken(settings);
  const response = await fetch(`${settings.baseUrl}/api/rating/v2403/Shop`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json",
      transId: transactionId,
      transactionSrc: "DataPlus",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
  const result = await readJson(response);
  if (!response.ok) {
    const errors = result.response?.errors || result.Response?.ResponseStatus || [];
    const message = Array.isArray(errors) ? errors.map((error) => error.message || error.Message || error.code).filter(Boolean).join("; ") : text(errors);
    throw new Error(`UPS Rating API failed (${response.status}): ${message || "Unknown UPS error."}`);
  }
  const shipments = result.RateResponse?.RatedShipment;
  const rows = Array.isArray(shipments) ? shipments : shipments ? [shipments] : [];
  const quotedAt = new Date().toISOString();
  const rates = rows.map((shipment, index) => {
    const price = amountFromShipment(shipment);
    const serviceCode = text(shipment.Service?.Code);
    const time = shipment.TimeInTransit?.ServiceSummary || {};
    return {
      id: text(shipment.RateChart || shipment.BillingWeight?.Weight || `ups-${serviceCode}-${index}`),
      provider: "ups_direct",
      carrier: "UPS",
      service: text(shipment.Service?.Description) || serviceLabel(serviceCode),
      serviceCode,
      amount: price.amount,
      currency: price.currency,
      deliveryDays: Number(time.EstimatedArrival?.BusinessDaysInTransit || 0) || 0,
      deliveryEstimate: text(time.EstimatedArrival?.Arrival?.Date || time.EstimatedArrival?.Date),
      quotedAt,
      rateSource: price.negotiated ? "ups_negotiated" : "ups_account",
      warning: price.negotiated ? "" : "UPS did not identify this response as a negotiated rate.",
    };
  }).filter((rate) => rate.amount > 0);
  return {
    status: {
      ...publicStatus(env, runtime),
      ok: true,
      transactionId,
      rateCount: rates.length,
      cheapestAmount: rates.length ? Math.min(...rates.map((rate) => rate.amount)) : null,
    },
    rates,
  };
}

function list(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function trackingActivityTime(activity = {}) {
  const gmtDate = text(activity.gmtDate);
  const gmtTime = text(activity.gmtTime).padStart(6, "0");
  const gmtOffset = text(activity.gmtOffset);
  if (/^\d{8}$/.test(gmtDate) && /^\d{6}$/.test(gmtTime) && /^[+-]\d{2}:?\d{2}$/.test(gmtOffset)) {
    const offset = gmtOffset.includes(":") ? gmtOffset : `${gmtOffset.slice(0, 3)}:${gmtOffset.slice(3)}`;
    const parsed = new Date(`${gmtDate.slice(0, 4)}-${gmtDate.slice(4, 6)}-${gmtDate.slice(6, 8)}T${gmtTime.slice(0, 2)}:${gmtTime.slice(2, 4)}:${gmtTime.slice(4, 6)}${offset}`);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
  }
  const date = text(activity.date);
  const time = text(activity.time).padStart(6, "0");
  if (/^\d{8}$/.test(date) && /^\d{6}$/.test(time)) {
    const parsed = new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}`);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
  }
  return "";
}

function trackingActivityText(activity = {}) {
  const status = activity.status && typeof activity.status === "object" ? activity.status : {};
  return text(status.simplifiedTextDescription || status.simplifiedText || status.description || status.statusDescription || activity.description || activity.statusDescription || status.type || status.code);
}

function trackingDeliveryDateTime(pkg = {}, activities = []) {
  const deliveredActivity = activities.find((activity) => activity.status === "delivered")
    || activities.find((activity) => /delivered/i.test(activity.description || ""));
  if (deliveredActivity?.occurredAt) return deliveredActivity.occurredAt;
  const deliveryDate = list(pkg.deliveryDate || pkg.DeliveryDate)
    .find((entry) => text(entry.type || entry.Type).toUpperCase() === "DEL");
  const deliveryTime = list(pkg.deliveryTime || pkg.DeliveryTime)
    .find((entry) => text(entry.type || entry.Type).toUpperCase() === "DEL");
  const date = text(deliveryDate?.date || deliveryDate?.Date);
  const time = text(deliveryTime?.endTime || deliveryTime?.EndTime).padStart(6, "0");
  if (!/^\d{8}$/.test(date)) return "";
  const parsed = new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${/^\d{6}$/.test(time) ? `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}` : "00:00:00"}`);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : "";
}

function deliveryEvidenceFromPackage(pkg = {}, activities = []) {
  const information = pkg.deliveryInformation || pkg.DeliveryInformation || {};
  const signature = information.signature || information.Signature || {};
  const photo = information.deliveryPhoto || information.DeliveryPhoto || {};
  const pod = information.pod || information.POD || information.Pod || {};
  const artifacts = [
    { kind: "proof_of_delivery", contentBase64: text(pod.content || pod.Content) },
    { kind: "delivery_photo", contentBase64: text(photo.photo || photo.Photo) },
    { kind: "signature_confirmation", contentBase64: text(signature.image || signature.Image) },
  ].filter((artifact) => artifact.contentBase64);
  return {
    deliveredAt: trackingDeliveryDateTime(pkg, activities),
    location: text(information.location || information.Location),
    receivedBy: text(information.receivedBy || information.ReceivedBy),
    photoDispositionCode: text(photo.photoDispositionCode || photo.PhotoDispositionCode),
    photoCaptureIndicator: text(photo.photoCaptureInd || photo.PhotoCaptureInd),
    hasProofOfDelivery: artifacts.some((artifact) => artifact.kind === "proof_of_delivery"),
    hasDeliveryPhoto: artifacts.some((artifact) => artifact.kind === "delivery_photo"),
    hasSignatureImage: artifacts.some((artifact) => artifact.kind === "signature_confirmation"),
    artifacts,
  };
}

function trackingStatusFromText(value, physicalScan = false) {
  const status = text(value).toLowerCase();
  if (/deliver(ed|y complete)/.test(status)) return "delivered";
  if (/(out for delivery|on the way|in transit|origin scan|departure scan|arrival scan|picked up|carrier received|we have your package|accepted by|departed|arrived at)/.test(status)) return "in_transit";
  if (/(delay|exception|weather|address information required|delivery attempted)/.test(status)) return "delayed";
  if (/(label created|shipper created|ready for ups|order processed|billing information received|shipment ready)/.test(status)) return "awaiting_pickup";
  return physicalScan ? "in_transit" : "awaiting_pickup";
}

function parseTrackingResponse(payload = {}, trackingNumber = "") {
  const shipments = list(payload.trackResponse?.shipment || payload.TrackResponse?.Shipment || payload.shipment);
  const packages = shipments.flatMap((shipment) => list(shipment.package || shipment.Package).map((pkg) => ({ shipment, pkg })));
  const selected = packages.find(({ pkg }) => text(pkg.trackingNumber || pkg.TrackingNumber).toUpperCase() === text(trackingNumber).toUpperCase()) || packages[0] || { shipment: shipments[0] || {}, pkg: {} };
  const currentStatus = selected.pkg.currentStatus || selected.pkg.CurrentStatus || selected.shipment.currentStatus || selected.shipment.CurrentStatus || {};
  const activities = list(selected.pkg.activity || selected.pkg.Activity || selected.shipment.activity || selected.shipment.Activity).map((activity) => ({
    description: trackingActivityText(activity),
    occurredAt: trackingActivityTime(activity),
    physical: activity.logicalScan === false || text(activity.logicalScan).toLowerCase() === "false",
    code: text(activity.status?.code || activity.Status?.Code),
    type: text(activity.status?.type || activity.Status?.Type),
    location: text(activity.location?.address?.city || activity.Location?.Address?.City),
    state: text(activity.location?.address?.stateProvince || activity.Location?.Address?.StateProvince),
    country: text(activity.location?.address?.countryCode || activity.Location?.Address?.CountryCode),
  }));
  const physicalActivities = activities.filter((activity) => activity.physical);
  const latestActivity = activities.slice().sort((left, right) => new Date(right.occurredAt || 0).getTime() - new Date(left.occurredAt || 0).getTime())[0] || null;
  const latestPhysicalActivity = physicalActivities.slice().sort((left, right) => new Date(right.occurredAt || 0).getTime() - new Date(left.occurredAt || 0).getTime())[0] || null;
  const statusDescription = text(currentStatus.simplifiedTextDescription || currentStatus.simplifiedText || currentStatus.description || currentStatus.statusDescription || latestActivity?.description || currentStatus.type || currentStatus.code);
  const physicalScan = Boolean(latestPhysicalActivity);
  const normalizedStatus = trackingStatusFromText(statusDescription || latestActivity?.description, physicalScan);
  const deliveryEvidence = deliveryEvidenceFromPackage(selected.pkg, activities.map((activity) => ({ ...activity, status: trackingStatusFromText(activity.description, activity.physical) })));
  return {
    trackingNumber: text(selected.pkg.trackingNumber || selected.pkg.TrackingNumber || trackingNumber),
    status: normalizedStatus,
    statusDescription: statusDescription || normalizedStatus.replaceAll("_", " "),
    physicalScan,
    physicalScanAt: latestPhysicalActivity?.occurredAt || "",
    latestActivityAt: latestActivity?.occurredAt || "",
    latestActivity: latestActivity?.description || statusDescription || "",
    activityCount: activities.length,
    activities,
    service: text(selected.pkg.service?.description || selected.pkg.Service?.Description || selected.shipment.service?.description || selected.shipment.Service?.Description),
    deliveryEvidence,
  };
}

async function trackShipment(trackingNumber, env = process.env, runtime = {}) {
  const inquiryNumber = text(trackingNumber);
  if (!inquiryNumber) throw new Error("UPS tracking number is required.");
  const settings = config(env, runtime);
  if (!settings.configured) throw new Error("UPS credentials are not configured for carrier scan checks.");
  const token = await accessToken(settings);
  const transactionId = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
  const request = async (includeEvidence) => {
    const query = new URLSearchParams({
      locale: "en_US",
      returnSignature: includeEvidence ? "true" : "false",
      returnMilestones: "true",
      returnPOD: includeEvidence ? "true" : "false",
    });
    const response = await fetch(`${settings.baseUrl}/api/track/v1/details/${encodeURIComponent(inquiryNumber)}?${query.toString()}`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        transId: transactionId,
        transactionSrc: "DataPlus",
      },
      signal: AbortSignal.timeout(20_000),
    });
    return { response, payload: await readJson(response) };
  };
  let { response, payload } = await request(true);
  let evidenceRequestError = "";
  if (!response.ok && [400, 403].includes(response.status)) {
    const firstErrors = payload.response?.errors || payload.trackResponse?.response?.errors || [];
    evidenceRequestError = list(firstErrors).map((error) => error.message || error.Message || error.code).filter(Boolean).join("; ") || `UPS HTTP ${response.status}`;
    ({ response, payload } = await request(false));
  }
  if (!response.ok) {
    const errors = payload.response?.errors || payload.trackResponse?.response?.errors || [];
    const message = list(errors).map((error) => error.message || error.Message || error.code).filter(Boolean).join("; ");
    throw new Error(`UPS Tracking API failed (${response.status}): ${message || "Unknown UPS error."}`);
  }
  return { ...parseTrackingResponse(payload, inquiryNumber), transactionId, source: "ups_api", evidenceRequestError };
}

async function voidShipment(input, env = process.env, runtime = {}) {
  const settings = config(env, runtime), number = text(input.carrierShipmentId || input.trackingNumber);
  if (!settings.configured || settings.environment !== 'production' || !/^1Z[A-Z0-9]{16}$/.test(number)) throw new Error('The original production UPS account and shipment number are required.');
  const token = await accessToken(settings);
  const response = await fetch(`${settings.baseUrl}/api/shipments/v2409/void/cancel/${number}`, { method: 'DELETE', redirect: 'error', headers: { authorization: `Bearer ${token}`, accept: 'application/json', transId: crypto.randomUUID().replace(/-/g, ''), transactionSrc: 'DataPlus' }, signal: AbortSignal.timeout(30000) });
  const data = await readJson(response);
  if (!response.ok) throw Object.assign(new Error('UPS did not accept this void request.'), { carrierRejected: response.status >= 400 && response.status < 500 && ![404,408,409,429].includes(response.status) });
  const result = data.VoidShipmentResponse;
  if (String(result?.Response?.ResponseStatus?.Code) !== '1' || (result?.SummaryResult?.Status && String(result.SummaryResult.Status.Code) !== '1')) throw new Error('UPS has not confirmed the shipment void.');
  return { status: 'voided', refundStatus: 'pending', message: 'UPS confirmed the void. Any postage credit still needs confirmation in UPS billing.' };
}
module.exports = { voidShipment, cityStateLookup, streetAddressCandidates, validateAddress, addressValidationCandidates, config, countryCode, createShipment, deliveryEvidenceFromPackage, parseTrackingResponse, publicStatus, selectPostalCandidate, shopRates, stateProvinceCode, suggestPostalCodes, trackShipment, trackingStatusFromText, upsAddress, verifyCredentials };
