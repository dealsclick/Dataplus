const crypto = require('node:crypto');
const { normalizeRates, ratePayload } = require('./standalone-labels');

const key = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean = value => String(value ?? '').trim();
const pounds = p => p.weight * ({ lb: 1, oz: 1 / 16, kg: 2.20462262185, g: 0.00220462262185 }[p.weightUnit]);
function carrierInput(shipment, reference) {
  const p = shipment.parcel;
  return { from: shipment.from, to: shipment.to, reference: shipment.reference || reference, shipDate: shipment.shipDate, residential: shipment.residential !== false,
    package: { weight: pounds(p), weightUnit: 'lb', dimensionUnit: 'in', ...Object.fromEntries(['length', 'width', 'height'].map(k => [k, p[k] / (p.dimensionUnit === 'cm' ? 2.54 : 1)])) } };
}
function unavailableVeeqo(response) {
  const rows = response.unavailable_quotes || response.unavailable || [];
  return (Array.isArray(rows) ? rows : []).map((r, i) => ({ id: `veeqo-unavailable-${i}`, carrier: clean(r.sub_carrier_id || r.service_carrier || r.carrier || 'Veeqo'), service: clean(r.service_name || r.name || r.title || 'Shipping'), reason: (r.unavailable_reasons || []).map(x => clean(x.message || x)).join(' ') || 'This service is unavailable for this shipment.' }));
}
function createStandaloneLabelProviders({ settings, config, request, ups, usps, echo, credentials, env = process.env, echoEnabled = true }) {
  // Standalone choices intentionally do not inherit automated fulfillment preferences.
  // Credentials and the selected API environment still come from the existing connections.
  const standaloneEnv = { ...env, UPS_RATING_ENABLED: 'true', USPS_API_ENABLED: 'true' };
  const upsCredentials = credentials.getUps(), uspsCredentials = credentials.getUsps(), echoCredentials = credentials.getEchoSync();
  const upsConfig = ups.config(standaloneEnv, upsCredentials), uspsConfig = usps.config(standaloneEnv, uspsCredentials);
  const echoStatus = echo.publicStatus(echoCredentials);
  return [
    { id: 'veeqo', name: 'Veeqo', enabled: true, connected: Boolean(config.apiKey || config.accessToken), canPurchase: true,
      credentialKey: key([config.baseUrl, config.apiKey, config.accessToken]),
      note: 'All services returned by Veeqo, including your own and Veeqo-negotiated accounts. Veeqo may exclude services hidden in its own account settings.',
      async quote(shipment, reference) {
        const response = await request('/shipping/api/v1/rates', { method: 'POST', body: { ...ratePayload(shipment, reference), include_unavailable_quotes: true, include_amazon_rates: true } }, settings);
        return { rates: normalizeRates(response).map(r => ({ ...r, accountLabel: r.ownAccount ? 'Own carrier account via Veeqo' : 'Veeqo-negotiated account' })), unavailableRates: unavailableVeeqo(response), expiresAt: response.expires_at };
      },
      async buy(_shipment, rate, _reference, services) {
        const response = await request('/shipping/api/v1/shipments', { method: 'POST', body: { label_format: 'PDF', ...(rate.requestToken ? { request_token: rate.requestToken } : {}), shipments: [{ ...services, remote_shipment_id: rate.remoteShipmentId, rate_id: rate.bookingRateId || rate.id }] } }, settings);
        const shipment = response.successful?.[rate.remoteShipmentId];
        if (!shipment) {
          const messages = response.failed?.[rate.remoteShipmentId]?.error_messages;
          return { status: messages?.length ? 'failed' : 'needs_review', message: messages?.length ? messages.map(String).join(' ').slice(0, 600) : 'Veeqo did not confirm the purchase. Check its status before buying another label.' };
        }
        return { shipment };
      },
      recover: record => request(`/shipping/api/v1/shipments/${encodeURIComponent(record.remoteShipmentId)}`, {}, settings),
      file: record => request(`/shipping/api/v1/shipments/${encodeURIComponent(record.remoteShipmentId)}/label.pdf`, { raw: true, headers: { accept: 'application/pdf' } }, settings)
    },
    { id: 'ups', name: 'UPS direct', enabled: true, connected: upsConfig.configured, canPurchase: upsConfig.environment === 'production', environment: upsConfig.environment,
      credentialKey: key([upsConfig.baseUrl, upsConfig.clientId, upsConfig.clientSecret, upsConfig.accountNumber]),
      note: 'All UPS services returned for this package, billed to your connected UPS account.',
      async quote(shipment, reference) {
        const result = await ups.shopRates(carrierInput(shipment, reference), standaloneEnv, upsCredentials);
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
        const unavailableReason = upsConfig.environment !== 'production' ? 'Test connection: comparison only.' : shipment.shipDate !== today ? 'Direct UPS booking supports today\'s ship date. Choose today and refresh rates to buy.' : !shipment.from.phone || !shipment.to.phone ? 'Enter sender and recipient phone numbers, then refresh rates to buy directly from UPS.' : '';
        return { rates: result.rates.map((r, i) => ({ ...r, id: `ups:${r.serviceCode}:${i}`, accountLabel: 'Connected UPS account', unavailableReason: unavailableReason || (!r.serviceCode ? 'UPS did not return a bookable service code.' : '') })) };
      },
      async buy(shipment, rate, reference) {
        const result = await ups.createShipment({ ...carrierInput(shipment, reference), serviceCode: rate.serviceCode, description: shipment.reference || 'Standalone shipment' }, standaloneEnv, upsCredentials);
        return { shipment: { tracking_number: result.trackingNumber, shipment_identification_number: result.shipmentIdentificationNumber, label_content: result.content.toString('base64'), total_charge: Number.isFinite(result.amount) && result.amount > 0 ? { value: result.amount, unit: result.currency } : undefined } };
      }
    },
    { id: 'usps', name: 'USPS direct', enabled: true, connected: uspsConfig.configured, canPurchase: false, environment: uspsConfig.environment,
      credentialKey: key([uspsConfig.baseUrl, uspsConfig.clientId, uspsConfig.clientSecret, uspsConfig.accountNumber]),
      note: 'All eligible USPS mail classes. Direct USPS is rate comparison only; choose a USPS rate through Veeqo to buy a label.',
      async quote(shipment, reference) {
        const result = await usps.shopRates({ ...carrierInput(shipment, reference), includeAllServices: true }, standaloneEnv, uspsCredentials);
        return { rates: result.rates.map(r => ({ ...r, deliveryEstimate: r.deliveryDate || '', accountLabel: uspsConfig.accountNumber ? 'Connected USPS account' : 'USPS commercial pricing', unavailableReason: 'Comparison only: direct USPS label payments are not connected. USPS labels can be purchased through Veeqo.' })) };
      }
    },
    { id: 'echosync', name: 'EchoSync freight', enabled: echoEnabled, connected: echoStatus.shipperConfigured, canPurchase: false, scope: 'freight',
      credentialKey: key([echoCredentials.shipperUsername, echoCredentials.shipperApiKey]),
      note: 'LTL quotes require freight class and pallet details. Book the freight shipment with Echo.',
      async quote(shipment) {
        const freight = shipment.freight, weight = Math.ceil(pounds(shipment.parcel));
        if (!(weight > 0 && weight < 20000)) throw new Error('EchoSync freight weight must be below 20,000 lb.');
        const response = await echo.quoteLtl({ OriginPostalCode: shipment.from.postalCode, OriginCountryCode: 'US', OriginType: 'BUSINESS', DestinationPostalCode: shipment.to.postalCode, DestinationCountryCode: 'US', DestinationType: freight.residential ? 'RESIDENTIAL' : 'BUSINESS', ...(freight.residential ? { DestinationAccessorials: 'RESIDENTIALDELIVERY' } : {}), PickUpDate: `${shipment.shipDate.slice(5, 7)}/${shipment.shipDate.slice(8, 10)}/${shipment.shipDate.slice(0, 4)}`, PalletQuantity: freight.pallets, UnitOfWeight: 'LB', Items: [{ NmfcClass: freight.class, Weight: weight }] }, echoCredentials);
        const rows = response.Rates || response.rates || [];
        return { rates: rows.map((r, i) => ({ id: `echosync:${i}`, carrier: clean(r.CarrierName || r.carrierName || 'Echo carrier'), service: `LTL freight${r.CarrierGuarantee ? ` · ${r.CarrierGuarantee}` : ''}`, amount: Number(r.TotalCharge ?? r.totalCharge), currency: 'USD', deliveryEstimate: r.CarrierTransitDays ? `${r.CarrierTransitDays} business days` : '', accountLabel: 'Connected EchoSync account', unavailableReason: 'Freight quote only: arrange booking and shipping documents with Echo.' })) };
      }
    }
  ];
}
function publicProviders(providers) {
  return providers.map(({ id, name, enabled, connected, canPurchase, environment, scope, note }) => ({ id, name, enabled, connected, canPurchase, environment, scope, note }));
}
module.exports = { carrierInput, createStandaloneLabelProviders, publicProviders };
