<script setup lang="ts">
// Customer storefront token only. Never pass a DataPlus service key to this component.
type Destination = { line1: string; line2?: string; city: string; state: string; postalCode: string; country: 'US' }
type Rate = { id: string; carrier: string; service: string; amountMinor: number; eligibleForCheckout: boolean }
type Quote = { quoteId: string; expiresAt: string; rates: (Rate & { eligibleForEstimate?: boolean })[]; status: string; estimateOnly?: boolean; fullAddressRequired?: boolean; providers: { provider: string; status: string; message: string }[] }
const props = defineProps<{ cartId: string; cartRevision: string; destination: Destination; storefrontToken: string; djangoBaseUrl?: string }>()
const emit = defineEmits<{ selected: [value: { quote_id: string; rate_id: string; amount_minor: number; currency: string }]; addressRequired: [] }>()
const quote = ref<Quote | null>(null), pending = ref(false), error = ref(''), selected = ref('')
const destinationMode = ref<'zip' | 'address'>('address'), zip = ref(props.destination.postalCode || '')
watch(() => props.destination.postalCode, value => { zip.value = value })
const requestDestination = computed(() => destinationMode.value === 'zip' ? { postalCode: zip.value, country: 'US' } : props.destination)
const displayRates = computed(() => quote.value?.rates.filter(rate => quote.value?.estimateOnly ? rate.eligibleForEstimate : rate.eligibleForCheckout) || [])
function fullAddress() { destinationMode.value = 'address'; emit('addressRequired') }
let controller: AbortController | undefined
const fingerprint = computed(() => JSON.stringify([props.cartId, props.cartRevision, destinationMode.value, requestDestination.value]))
watch(fingerprint, () => { controller?.abort(); quote.value = null; selected.value = ''; error.value = '' })
onBeforeUnmount(() => controller?.abort())
const price = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100)
const headers = computed(() => ({ Authorization: 'Bearer ' + props.storefrontToken }))
async function calculate() {
  controller?.abort(); controller = new AbortController()
  const signal = controller.signal, snapshot = fingerprint.value
  pending.value = true; error.value = ''; selected.value = ''
  try {
    const result = await $fetch<Quote>((props.djangoBaseUrl || '') + '/api/v1/checkout/shipping-quotes/', {
      method: 'POST', headers: headers.value, body: { cart_id: props.cartId, destination: requestDestination.value, destination_mode: destinationMode.value }, signal, timeout: 35000,
    })
    if (!signal.aborted && snapshot === fingerprint.value) quote.value = result
  } catch (cause) {
    if (!signal.aborted) {
      const data = (cause as { data?: { code?: string } }).data
      error.value = data?.code === 'full_address_required' ? 'Enter the full shipping address to calculate available services.' : 'Shipping could not be calculated. Please try again or request a shipping quote.'
      if (data?.code === 'full_address_required') fullAddress()
    }
  } finally { if (controller?.signal === signal) pending.value = false }
}
async function choose(rate: Rate) {
  if (quote.value?.estimateOnly || !rate.eligibleForCheckout) { fullAddress(); return }
  if (!quote.value || Date.parse(quote.value.expiresAt) <= Date.now()) { error.value = 'Shipping estimate expired. Calculate again.'; return }
  controller?.abort(); controller = new AbortController()
  const signal = controller.signal, snapshot = fingerprint.value, quoteId = quote.value.quoteId
  pending.value = true; error.value = ''
  try {
    const result = await $fetch<{ quote_id: string; rate_id: string; amount_minor: number; currency: string }>(
      (props.djangoBaseUrl || '') + '/api/v1/checkout/shipping-selection/', {
        method: 'POST', headers: headers.value,
        body: { cart_id: props.cartId, destination: props.destination, quote_id: quoteId, rate_id: rate.id }, signal, timeout: 35000,
      })
    if (!signal.aborted && snapshot === fingerprint.value) { selected.value = result.rate_id; emit('selected', result) }
  } catch { if (!signal.aborted) error.value = 'Shipping changed. Recalculate before confirming your order.' }
  finally { if (controller?.signal === signal) pending.value = false }
}
</script>

<template>
  <UCard>
    <template #header><h2 class="font-semibold">Shipping</h2></template>
    <div class="grid gap-3">
      <fieldset class="flex flex-wrap gap-4" :disabled="pending">
        <legend class="mb-2 text-sm font-medium">Calculate shipping with</legend>
        <label class="flex items-center gap-2 text-sm"><input v-model="destinationMode" type="radio" value="zip">Destination ZIP (estimate)</label>
        <label class="flex items-center gap-2 text-sm"><input v-model="destinationMode" type="radio" value="address">Full shipping address</label>
      </fieldset>
      <label v-if="destinationMode === 'zip'" class="grid gap-1 text-sm">Destination ZIP
        <UInput v-model="zip" inputmode="numeric" maxlength="10" placeholder="10118" />
      </label>
      <p v-if="destinationMode === 'zip'" class="text-sm text-muted">USPS and Echo freight estimates when connected. Full address is required to compare all carriers and confirm checkout.</p>
      <UButton :loading="pending" :disabled="pending" @click="calculate">Calculate shipping</UButton>
      <p v-if="error" role="alert" class="text-sm text-red-600">{{ error }}</p>
      <button v-for="rate in displayRates" :key="rate.id" type="button"
        class="flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left"
        :class="selected === rate.id ? 'border-primary bg-primary/5' : ''" :disabled="pending" @click="choose(rate)">
        <span class="min-w-0 break-words text-sm">{{ rate.carrier }} · {{ rate.service }}<span v-if="quote?.estimateOnly" class="block text-xs text-muted">Estimate only · enter full address to continue</span></span>
        <span class="shrink-0 text-sm font-semibold">{{ price(rate.amountMinor) }}</span>
      </button>
      <UButton v-if="quote?.estimateOnly" variant="outline" @click="fullAddress">Enter full shipping address</UButton>
      <p v-for="provider in quote?.providers.filter(value => value.status === 'address_required') || []" :key="provider.provider" class="text-sm text-muted">{{ provider.message }}</p>
      <p v-if="quote && !displayRates.length" class="text-sm text-muted">
        Shipping needs a custom quote. Contact us to complete this order.
      </p>
    </div>
  </UCard>
</template>
