"use strict";

class ShippingPlanningError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.status = statusCode;
  }
}

const profile = (weight, length, width, height, maxUnitsPerPackage = 1, freightClass = "70") => ({
  weight,
  length,
  width,
  height,
  maxUnitsPerPackage,
  freightClass
});

// These server-side profiles support the isolated mockup catalog. Production must
// resolve the same fields from the approved DataPlus product shipping record.
const DEMO_SHIPPING_PROFILES = Object.freeze({
  "BUS103645TRV": profile(1.1, 6, 4, 4, 8, "65"),
  "BUS103642TRV": profile(1.4, 7, 5, 4, 8, "65"),
  "BUS103644TRV": profile(1.2, 7, 5, 4, 8, "65"),
  "BUS106625TRV": profile(0.8, 7, 5, 3, 10, "65"),
  "BUS124874TRV": profile(0.3, 5, 4, 1, 20, "65"),
  "BUS124877TRV": profile(1.2, 9, 6, 3, 8, "65"),
  "BUS708594GEC": profile(4.5, 15, 11, 8, 2),
  "BUSB2051435GEC": profile(18, 21, 15, 12, 1),
  "BUSB3224574GEC": profile(24, 22, 16, 12, 1),
  "BUSB248154GEC": profile(36, 22, 16, 10, 1),
  "BUS885464TRV": profile(9.2, 12, 8, 12, 1, "55"),
  "BS-FLT-101": profile(12, 18, 14, 10, 1),
  "BS-FLT-118": profile(7, 15, 10, 8, 2),
  "BS-FLT-204": profile(11, 18, 12, 9, 1),
  "BS-FLT-229": profile(5, 14, 10, 8, 2),
  "BS-FLT-317": profile(8, 14, 10, 8, 2),
  "BS-FLT-318": profile(9, 15, 11, 8, 2),
  "BS-FLT-344": profile(6, 18, 18, 3, 2),
  "BS-FLT-422": profile(14, 32, 8, 8, 1),
  "BS-1001": profile(11, 16, 12, 11, 1, "55"),
  "BS-1044": profile(8, 14, 10, 10, 1, "55"),
  "BS-2208": profile(16, 18, 14, 12, 1, "55"),
  "BS-10276": profile(10, 18, 12, 10, 1),
  "BS-10388": profile(8, 16, 12, 8, 1),
  "BS-10431": profile(7, 15, 11, 8, 1),
  "BS-10482": profile(9, 17, 12, 9, 1),
  "BS-10501": profile(11, 18, 13, 10, 1),
  "4510-01-426-4187": profile(4, 12, 8, 7, 2),
  "4510-01-521-9866": profile(5, 13, 9, 8, 2),
  "5120-00-900-6097": profile(12, 36, 8, 4, 1),
  "5120-01-367-3794": profile(1.2, 12, 4, 3, 6),
  "5340-00-158-3805": profile(3, 8, 6, 4, 4),
  "5340-01-384-2016": profile(2, 9, 7, 3, 4),
  "BS-FRT-DEMO": { ...profile(220, 48, 40, 48, 1, "70"), freightRequired: true }
});

function cleanText(value, maximum) {
  return String(value || "").trim().slice(0, maximum);
}

function destinationFrom(body) {
  const source = body?.to || {};
  const destination = {
    line1: cleanText(source.line1, 160),
    city: cleanText(source.city, 100),
    state: cleanText(source.state, 40),
    postalCode: cleanText(source.postalCode, 16),
    country: cleanText(source.country || "US", 2).toUpperCase()
  };
  if (!destination.line1 || !destination.city || !destination.state || !destination.postalCode) {
    throw new ShippingPlanningError(400, "A complete destination address is required.");
  }
  if (destination.country !== "US") {
    throw new ShippingPlanningError(400, "This checkout mockup currently supports US destinations only.");
  }
  return destination;
}

function lineItemsFrom(body) {
  if (!Array.isArray(body?.items) || body.items.length < 1 || body.items.length > 50) {
    throw new ShippingPlanningError(400, "Provide between 1 and 50 cart lines.");
  }
  const items = body.items.map((item) => {
    const sku = cleanText(item?.sku, 80);
    const qty = Number(item?.qty);
    if (!sku || !Number.isSafeInteger(qty) || qty < 1 || qty > 100) {
      throw new ShippingPlanningError(400, "Every cart line needs a valid SKU and quantity.");
    }
    return { sku, qty };
  });
  if (items.reduce((total, item) => total + item.qty, 0) > 500) {
    throw new ShippingPlanningError(400, "The cart quantity is too large for online rate calculation.");
  }
  return items;
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function validateProfile(sku, value) {
  const result = {
    weight: positive(value?.weight),
    length: positive(value?.length),
    width: positive(value?.width),
    height: positive(value?.height),
    maxUnitsPerPackage: Math.max(1, Math.floor(positive(value?.maxUnitsPerPackage) || 1)),
    freightClass: cleanText(value?.freightClass, 20),
    freightRequired: value?.freightRequired === true
  };
  if (!result.weight || !result.length || !result.width || !result.height || !result.freightClass) {
    throw new ShippingPlanningError(422, `Shipping measurements are incomplete for ${sku}. Contact BuySupply for a quote.`);
  }
  return result;
}

function parcelWithinLimits(parcel) {
  const dimensions = [parcel.length, parcel.width, parcel.height].sort((left, right) => right - left);
  const [length, width, height] = dimensions;
  return parcel.weight <= 150 && length <= 108 && length + (2 * width) + (2 * height) <= 165;
}

function packageFor(profileValue, units) {
  const dimensions = [profileValue.length, profileValue.width, profileValue.height * units].sort((left, right) => right - left);
  return {
    weight: Number(((profileValue.weight * units) + 0.25).toFixed(2)),
    weightUnit: "lb",
    length: Number(dimensions[0].toFixed(2)),
    width: Number(dimensions[1].toFixed(2)),
    height: Number(dimensions[2].toFixed(2)),
    dimensionUnit: "in"
  };
}

function planParcels(lines) {
  const packages = [];
  for (const line of lines) {
    let remaining = line.qty;
    while (remaining > 0) {
      let units = Math.min(remaining, line.profile.maxUnitsPerPackage);
      let parcel = packageFor(line.profile, units);
      while (units > 1 && !parcelWithinLimits(parcel)) {
        units -= 1;
        parcel = packageFor(line.profile, units);
      }
      if (!parcelWithinLimits(parcel)) return null;
      packages.push(parcel);
      if (packages.length > 10) return null;
      remaining -= units;
    }
  }
  return packages;
}

function planFreight(lines, destination, residential) {
  const classes = new Set(lines.map((line) => line.profile.freightClass));
  if (classes.size !== 1) {
    throw new ShippingPlanningError(422, "This mixed freight order needs a reviewed shipping quote.");
  }
  const totalWeight = lines.reduce((total, line) => total + (line.profile.weight * line.qty), 0);
  const totalVolume = lines.reduce((total, line) => total + (line.profile.length * line.profile.width * line.profile.height * line.qty), 0);
  const pallets = Math.max(1, Math.ceil(totalWeight / 1500), Math.ceil(totalVolume / (48 * 40 * 60)));
  const height = Math.min(84, Math.max(36, Math.ceil(totalVolume / (48 * 40 * pallets))));
  return {
    to: destination,
    packages: [{
      weight: Number((totalWeight + (pallets * 45)).toFixed(2)),
      weightUnit: "lb",
      length: 48,
      width: 40,
      height,
      dimensionUnit: "in"
    }],
    residential,
    providers: ["echosync"],
    freight: {
      class: [...classes][0],
      pallets,
      residential,
      deliveryLiftgate: residential
    }
  };
}

async function planBuySupplyShipment(body, options = {}) {
  const destination = destinationFrom(body);
  const items = lineItemsFrom(body);
  const lookupProduct = options.lookupProduct || ((sku) => DEMO_SHIPPING_PROFILES[sku]);
  const lines = [];
  for (const item of items) {
    const storedProfile = await lookupProduct(item.sku);
    if (!storedProfile) {
      throw new ShippingPlanningError(422, `Shipping measurements are not available for ${item.sku}. Contact BuySupply for a quote.`);
    }
    lines.push({ ...item, profile: validateProfile(item.sku, storedProfile) });
  }
  const residential = Boolean(body.residential);
  const requiresFreight = lines.some((line) => line.profile.freightRequired);
  const packages = requiresFreight ? null : planParcels(lines);
  return requiresFreight || !packages
    ? { mode: "freight", request: planFreight(lines, destination, residential) }
    : { mode: "parcel", request: { to: destination, packages, residential } };
}

module.exports = {
  DEMO_SHIPPING_PROFILES,
  ShippingPlanningError,
  parcelWithinLimits,
  planBuySupplyShipment
};
