"use strict";

// Match the actual carrier and service across suppliers. Never transfer an
// estimated date, checkout ID or guarantee from a more expensive quote.
function checkoutRates(rates) {
  const clean = value => String(value || "").replace(/[®™]/g, "").replace(/\s+/g, " ").trim();
  const best = new Map();
  for (const rate of rates) {
    if (!rate.id || !Number.isSafeInteger(rate.amountCents) || rate.amountCents < 0 || rate.eligibleForCheckout === false) continue;
    const name = clean(rate.serviceName);
    const raw = clean(rate.provider);
    const carrier = ({ ups: "UPS", usps: "USPS", fedex: "FedEx", dhl: "DHL" })[raw.toLowerCase()] || raw;
    // A generic provider or an unnamed freight class is not a reliable service identifier.
    const tokens = name.toLowerCase().replace(/\ba\.?m\.?(?=\s|$)/g, "am");
    const prefix = carrier.toLowerCase() + " ";
    const service = tokens.startsWith(prefix) ? tokens.slice(prefix.length) : tokens;
    const key = /^(UPS|USPS|FedEx|DHL)$/.test(carrier) && service && !/^(shipping|service|freight|ltl)$/.test(service)
      ? JSON.stringify([carrier, service, rate.currency || "USD", Boolean(rate.guaranteed)])
      : rate.id;
    const current = best.get(key);
    if (!current || rate.amountCents < current.amountCents ||
        (rate.amountCents === current.amountCents && !current.deliveryDate && rate.deliveryDate)) {
      best.set(key, { ...rate, provider: carrier, serviceName: name });
    }
  }
  return [...best.values()].sort((a, b) => a.amountCents - b.amountCents);
}
module.exports = { checkoutRates };
