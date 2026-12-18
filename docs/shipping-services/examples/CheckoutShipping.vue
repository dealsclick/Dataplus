<script setup lang="ts">
// Customer storefront token only. Never pass a DataPlus service key to this component.
type Destination = { line1: string; line2?: string; city: string; state: string; postalCode: string; country: 'US' }
type Rate = { id: string; carrier: string; service: string; amountMinor: number; eligibleForCheckout: boolean }
type Quote = { quoteId: string; expiresAt: string; rates: Rate[]; status: string }
const props = defineProps<{ cartId: string; cartRevision: string; destination: Destination; storefrontToken: string; djangoBaseUrl?: string }>()
const emit = defineEmits<{ selected: [value: { quote_id: string; rate_id: string; amount_minor: number; currency: string }] }>()
const quote = ref<Quote | null>(null), pending = ref(false), error = ref(''), selected = ref('')
let controller: AbortController | undefined
const fingerprint = computed(() => JSON.stringify([props.cartId, props.cartRevision, props.destination]))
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
      method: 'POST', headers: headers.value, body: { cart_id: props.cartId, destination: props.destination }, signal, timeout: 35000,
    })
    if (!signal.aborted && snapshot === fingerprint.value) quote.value = result
  } catch {
    if (!signal.aborted) error.value = 'Shipping could not be calculated. Please try again or request a shipping quote.'
  } finally { if (controller?.signal === signal) pending.value = false }
}
async function choose(rate: Rate) {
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
      <UButton :loading="pending" :disabled="pending" @click="calculate">Calculate shipping</UButton>
      <p v-if="error" role="alert" class="text-sm text-red-600">{{ error }}</p>
      <button v-for="rate in quote?.rates.filter(row => row.eligibleForCheckout) || []" :key="rate.id" type="button"
        class="flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left"
        :class="selected === rate.id ? 'border-primary bg-primary/5' : ''" :disabled="pending" @click="choose(rate)">
        <span class="min-w-0 break-words text-sm">{{ rate.carrier }} · {{ rate.service }}</span>
        <span class="shrink-0 text-sm font-semibold">{{ price(rate.amountMinor) }}</span>
      </button>
      <p v-if="quote && !quote.rates.some(row => row.eligibleForCheckout)" class="text-sm text-muted">
        Shipping needs a custom quote. Contact us to complete this order.
      </p>
    </div>
  </UCard>
</template>
