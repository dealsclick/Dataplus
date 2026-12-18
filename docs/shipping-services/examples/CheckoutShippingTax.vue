<script setup lang="ts">
// The parent checkout calls Django, not DataPlus, and provides the result here.
// Keep DataPlus and TaxJar credentials out of Nuxt public runtimeConfig/browser.
type Totals = {
  status: string; checkoutReady: boolean; shippingAmountMinor?: number;
  taxAmountMinor: number | null; totalAmountMinor: number | null;
  error?: { message: string }; tax?: { sandbox: boolean };
}
const props = defineProps<{
  rates: { id: string; carrier: string; service: string; amountMinor: number }[];
  selectedRateId: string; totals?: Totals; pending?: boolean;
}>()
const emit = defineEmits<{ selectRate: [rateId: string] }>()
const money = (value?: number | null) => value == null ? "Pending" :
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value / 100)
</script>

<template>
  <section class="grid gap-4">
    <USelect :model-value="selectedRateId" :disabled="pending" class="w-full"
      :items="rates.map(rate => ({ label: `${rate.carrier} ${rate.service} · ${money(rate.amountMinor)}`, value: rate.id }))"
      @update:model-value="value => emit('selectRate', String(value))" />
    <!-- Parent sends only the selected rate ID to its authenticated Django
         endpoint; Django retrieves the bound quote/cart and recalculates tax. -->
    <div v-if="totals" class="grid gap-2 text-sm">
      <div class="flex justify-between"><span>Shipping</span><span>{{ money(totals.shippingAmountMinor) }}</span></div>
      <div class="flex justify-between"><span>Tax</span><span>{{ money(totals.taxAmountMinor) }}</span></div>
      <div class="flex justify-between font-semibold"><span>Total</span><span>{{ money(totals.totalAmountMinor) }}</span></div>
      <UAlert v-if="totals.error" color="error" :description="totals.error.message" />
      <UAlert v-else-if="totals.status === 'review_required'" color="warning" description="Product tax classification needs review before checkout." />
      <UAlert v-else-if="totals.tax?.sandbox" color="warning" description="Sandbox estimate. Production tax is required before checkout." />
    </div>
    <!-- Django sends trusted SKU/UNSPSC on tax items; mapping decisions stay in
         backend diagnostics. Null tax/total is pending, never zero tax.
         The checkout's payment/order button must also require a fresh production
         totals.checkoutReady value and an unchanged cart/address/rate. -->
  </section>
</template>
