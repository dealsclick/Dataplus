function compactBarcode(value) {
  return String(value || "").replace(/[^0-9A-Za-z]/g, "").trim();
}

function gs1CheckDigit(body) {
  const digits = String(body || "");
  if (!/^\d+$/.test(digits)) return "";
  let sum = 0;
  for (let index = digits.length - 1, position = 0; index >= 0; index -= 1, position += 1) {
    sum += Number(digits[index]) * (position % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

function hasValidGs1CheckDigit(value) {
  const digits = String(value || "");
  return /^\d{8,14}$/.test(digits) && gs1CheckDigit(digits.slice(0, -1)) === digits.slice(-1);
}

function barcodeLookupForms(value) {
  const barcode = compactBarcode(value);
  if (!barcode) return [];
  if (!/^\d+$/.test(barcode)) return [barcode];

  const forms = new Set([barcode]);
  const addComplete = (candidate) => {
    if (!candidate || !hasValidGs1CheckDigit(candidate)) return;
    forms.add(candidate);
    if (candidate.length === 12) {
      forms.add(`00${candidate}`);
      if (candidate.startsWith("0")) forms.add(candidate.slice(1));
    } else if (candidate.length === 13) {
      forms.add(`0${candidate}`);
      if (candidate.startsWith("0")) forms.add(candidate.slice(1));
    } else if (candidate.length === 14) {
      if (candidate.startsWith("00")) forms.add(candidate.slice(2));
      if (candidate.startsWith("0")) forms.add(candidate.slice(1));
    }
  };

  addComplete(barcode);
  if (barcode.length === 10) addComplete(`0${barcode}${gs1CheckDigit(`0${barcode}`)}`);
  if (barcode.length === 11) {
    addComplete(`0${barcode}`);
    addComplete(`${barcode}${gs1CheckDigit(barcode)}`);
  }
  for (const candidate of [...forms]) addComplete(candidate);
  return [...forms].filter(Boolean);
}

function barcodeIdentityKeys(value) {
  return barcodeLookupForms(value).map((entry) => entry.toLowerCase());
}

module.exports = {
  barcodeIdentityKeys,
  barcodeLookupForms,
  compactBarcode,
  gs1CheckDigit,
  hasValidGs1CheckDigit
};
