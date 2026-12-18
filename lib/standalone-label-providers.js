const crypto = require('node:crypto');
const { normalizeRates, ratePayload } = require('./standalone-labels');
const uspsLabelsApi = require('./usps-labels-purchase');
const echoBooking = require('./echo-labels-purchase');
const { createLabelPreferences } = require('./standalone-label-preferences');

const key = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean = value => String(value ?? '').trim();
const pounds = p => p.weight * ({ lb: 1, oz: 1 / 16, kg: 2.20462262185, g: 0.00220462262185 }[p.weightUnit]);
function carrierInput(shipment, reference) {
  const p = shipment.parcel;
  return { from: shipment.from, to: shipment.to, reference: shipment.reference || reference, uspsOptions: shipment.uspsOptions, shipDate: shipment.shipDate, residential: shipment.residential !== false,
    package: { weight: pounds(p), weightUnit: 'lb', dimensionUnit: 'in', ...Object.fromEntries(['length', 'width', 'height'].map(k => [k, p[k] / (p.dimensionUnit === 'cm' ? 2.54 : 1)])) } };
}
function unavailableVeeqo(response) {
  const rows = response.unavailable_quotes || response.unavailable || [];
  return (Array.isArray(rows) ? rows : []).map((r, i) => ({ id: `veeqo-unavailable-${i}`, carrier: clean(r.sub_carrier_id || r.service_carrier || r.carrier || 'Veeqo'), service: clean(r.service_name || r.name || r.title || 'Shipping'), reason: (r.unavailable_reasons || []).map(x => clean(x.message || x)).join(' ') || 'This service is unavailable for this shipment.' }));
}
function createStandaloneLabelProviders({ settings, carrierSettings = {}, config, request, ups, usps, echo, credentials, env = process.env, echoEnabled = true, uspsLabels = uspsLabelsApi }) {
  // Labels owns these switches independently of Fulfillment preferences.
  // Credentials and the selected API environment still come from the existing connections.
  const preferences = createLabelPreferences(carrierSettings);
  const standaloneEnv = { ...env, UPS_RATING_ENABLED: 'true', USPS_API_ENABLED: 'true' };
  const upsCredentials = credentials.getUps(), uspsCredentials = credentials.getUsps(), echoCredentials = credentials.getEchoSync();
  const upsConfig = ups.config(standaloneEnv, upsCredentials), uspsConfig = usps.config(standaloneEnv, uspsCredentials);
  const echoStatus = echo.publicStatus(echoCredentials);
  const uspsSetup = uspsLabels.labelReadiness(standaloneEnv, uspsCredentials);
  const uspsClient = uspsSetup.ready ? uspsLabels.createUspsLabelClient({ env: standaloneEnv, runtime: uspsCredentials, api: usps }) : null;
  return [
    { id: 'veeqo', name: 'Veeqo', enabled: true, connected: Boolean(config.apiKey || config.accessToken), canPurchase: true,
      credentialKey: key([config.baseUrl, config.apiKey, config.accessToken]),
      note: 'Enabled carrier services from your own and Veeqo-negotiated accounts. Veeqo also applies its own shipping settings.',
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
      ,voidTransport: { async cancel(record) {
        if (!/^[A-Za-z0-9_-]{1,200}$/.test(record.remoteShipmentId || '')) throw new Error('The original Veeqo shipment reference is missing.');
        const result = await request(`/shipping/api/v1/shipments/${record.remoteShipmentId}`, { method:'DELETE' }, settings);
        if (result?.cancelled !== true) throw new Error('Veeqo has not confirmed cancellation.');
        return { status:'voided',refundStatus:'pending',message:'Veeqo confirmed cancellation and requested a refund. Carrier eligibility and refund payment remain pending.' };
      } }
    },
    { id: 'ups', name: 'UPS direct', enabled: true, connected: upsConfig.configured, canPurchase: upsConfig.environment === 'production', environment: upsConfig.environment,
      credentialKey: key([upsConfig.baseUrl, upsConfig.clientId, upsConfig.clientSecret, upsConfig.accountNumber]),
      note: 'Enabled UPS services for this package, billed to your connected UPS account.',
      async quote(shipment, reference) {
        const result = await ups.shopRates(carrierInput(shipment, reference), standaloneEnv, upsCredentials);
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
        const unavailableReason = upsConfig.environment !== 'production' ? 'Test connection: comparison only.' : shipment.shipDate !== today ? 'Direct UPS booking supports today\'s ship date. Choose today and refresh rates to buy.' : !shipment.from.phone || !shipment.to.phone ? 'Enter sender and recipient phone numbers, then refresh rates to buy directly from UPS.' : '';
        return { rates: result.rates.map((r, i) => ({ ...r, id: `ups:${r.serviceCode}:${i}`, accountLabel: 'Connected UPS account', unavailableReason: unavailableReason || (!r.serviceCode ? 'UPS did not return a bookable service code.' : '') })) };
      },
      voidTransport: { cancel: record => ups.voidShipment(record, standaloneEnv, upsCredentials) },
      async buy(shipment, rate, reference) {
        const result = await ups.createShipment({ ...carrierInput(shipment, reference), serviceCode: rate.serviceCode, description: shipment.reference || 'Standalone shipment' }, standaloneEnv, upsCredentials);
        return { shipment: { tracking_number: result.trackingNumber, shipment_identification_number: result.shipmentIdentificationNumber, label_content: result.content.toString('base64'), total_charge: Number.isFinite(result.amount) && result.amount > 0 ? { value: result.amount, unit: result.currency } : undefined } };
      }
    },
    { id: 'usps', name: 'USPS direct', enabled: true, connected: uspsConfig.configured, canPurchase: uspsSetup.ready && uspsConfig.environment === 'production', purchaseSupported: true, setupRequired: uspsSetup.message, settingsUrl: '/settings?tab=shipping', environment: uspsConfig.environment,
      credentialKey: key([uspsConfig.baseUrl, uspsConfig.clientId, uspsConfig.clientSecret, uspsConfig.accountType, uspsConfig.accountNumber, uspsConfig.crid, uspsConfig.mid, uspsCredentials.permitZIP]),
      note: 'Buy and print USPS PDF labels using your linked USPS payment account. USPS Ship enrollment and labels/payments API access are required.',
      async quote(shipment, reference) {
        const result = await usps.shopRates({ ...carrierInput(shipment, reference), includeAllServices: true, priceType: shipment.uspsOptions?.priceType || 'COMMERCIAL' }, standaloneEnv, uspsCredentials);
        const setupBlock = uspsConfig.environment !== 'production' ? 'Test connection: these are test rates.' : uspsSetup.message;
        return { rates: result.rates.map(r => ({ ...r, documentName: 'Shipping label', deliveryEstimate: r.deliveryDate || '', accountLabel: shipment.uspsOptions?.priceType === 'CONTRACT' ? 'USPS contract pricing' : 'USPS commercial pricing', unavailableReason: setupBlock || uspsLabels.ratePurchaseBlock(r, shipment.uspsOptions) })) };
      },
      voidTransport: { prepare: record => { if(!uspsClient)throw new Error(uspsSetup.message);return uspsClient.authorization(record.shipment.uspsOptions?.priceType); }, cancel: record => uspsClient.cancel(record) },
      async preparePurchase(shipment, rate, reference) {
        if (!uspsClient) throw new Error(uspsSetup.message);
        await uspsClient.prepare(carrierInput(shipment, reference), rate, reference);
      },
      async buy(shipment, rate, reference, _services, { purchaseId }) {
        const result = await uspsClient.create(carrierInput(shipment, reference), rate, reference, purchaseId);
        return { shipment: { tracking_number: result.trackingNumber, label_content: result.content.toString('base64'), ...(result.amount != null ? { total_charge: { value: result.amount, unit: 'USD' } } : {}) } };
      },
      async recover(record) {
        if (!uspsClient) throw new Error(uspsSetup.message);
        const result = await uspsClient.reprint(record.id, record.shipment.uspsOptions?.priceType || 'COMMERCIAL');
        return { tracking_number: result.trackingNumber, booked_at: record.createdAt, label_content: result.content.toString('base64'), ...(result.amount != null ? { total_charge: { value: result.amount, unit: 'USD' } } : {}) };
      },
      async file(record) {
        if (!uspsClient) throw new Error(uspsSetup.message);
        return uspsClient.reprint(record.id, record.shipment.uspsOptions?.priceType || 'COMMERCIAL');
      }
    },
    { id: 'echosync', name: 'EchoSync freight', enabled: echoEnabled, connected: echoStatus.shipperConfigured, canPurchase: true, purchaseSupported: true, scope: 'freight', documentName: 'Bill of lading',
      credentialKey: key([echoCredentials.shipperUsername, echoCredentials.shipperApiKey]),
      note: 'Book the selected LTL carrier and print its bill of lading. Enter freight, contact, and pickup/delivery details for this shipment.',
      async quote(shipment) {
        const freight = shipment.freight, weight = Math.ceil(pounds(shipment.parcel));
        if (!(weight > 0 && weight < 20000)) throw new Error('EchoSync freight weight must be below 20,000 lb.');
        const fromExtras = echoBooking.accessorials(freight, true), toExtras = echoBooking.accessorials(freight, false);
        const response = await echo.quoteLtl({ OriginPostalCode: shipment.from.postalCode, OriginCountryCode: 'US', OriginType: freight.originResidential ? 'RESIDENTIAL' : 'BUSINESS', ...(fromExtras.length ? { OriginAccessorials: fromExtras.join(',') } : {}), DestinationPostalCode: shipment.to.postalCode, DestinationCountryCode: 'US', DestinationType: freight.residential ? 'RESIDENTIAL' : 'BUSINESS', ...(toExtras.length ? { DestinationAccessorials: toExtras.join(',') } : {}), PickUpDate: echoBooking.dateForEcho(shipment.shipDate), PalletQuantity: freight.pallets, UnitOfWeight: 'LB', Items: [{ NmfcClass: freight.class, Weight: weight }] }, echoCredentials);
        const rows = response.Rates || response.rates || [];
        return { rates: rows.map((r, i) => ({ id: `echosync:${i}`, carrier: clean(r.CarrierName || r.carrierName || 'Echo carrier'), carrierScac: clean(r.CarrierSCAC), carrierGuarantee: clean(r.CarrierGuarantee), carrierQuoteId: clean(r.QuoteId || response.QuoteId), service: `LTL freight${r.CarrierGuarantee ? ` · ${r.CarrierGuarantee}` : ''}`, amount: Number(r.TotalCharge ?? r.totalCharge), currency: 'USD', deliveryEstimate: r.CarrierTransitDays ? `${r.CarrierTransitDays} business days` : '', accountLabel: 'Connected EchoSync account', documentName: 'Bill of lading', purchaseAction: 'book_freight', unavailableReason: echoBooking.bookingBlock(shipment) || (!r.CarrierSCAC ? 'Echo did not return a bookable carrier SCAC.' : echoBooking.accessorialBlock(r, freight)) })) };
      },
      async preparePurchase(shipment, rate, _reference, { purchaseId }) { echoBooking.ltlPayload(shipment, carrierInput(shipment).package, rate, purchaseId); },
      async buy(shipment, rate, _reference, _services, { purchaseId }) {
        const result = await echo.createLtlShipment(echoBooking.ltlPayload(shipment, carrierInput(shipment).package, rate, purchaseId), echoCredentials);
        return { shipment: echoBooking.normalizedEchoShipment(result) };
      },
      recover: record => echoBooking.recoverEchoShipment(echo, echoCredentials, record),
      file: record => echoBooking.echoBOL(echo, echoCredentials, record)
    }
  ].map(provider => ({ ...provider, enabled: provider.enabled && preferences.providerEnabled(provider.id), rateAllowed: rate => preferences.rateAllowed(provider.id, rate) }));
}
function publicProviders(providers) {
  return providers.map(({ id, name, enabled, connected, canPurchase, environment, scope, note, purchaseSupported, setupRequired, settingsUrl, documentName }) => ({ id, name, enabled, connected, canPurchase, environment, scope, note, purchaseSupported, setupRequired, settingsUrl, documentName }));
}
module.exports = { carrierInput, createStandaloneLabelProviders, publicProviders };
