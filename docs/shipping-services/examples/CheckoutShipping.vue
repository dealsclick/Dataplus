<script setup lang="ts">
// Only a BuySupply storefront token reaches this component. DataPlus keys stay on Django.
type Destination={line1?:string;line2?:string;city?:string;state?:string;postalCode:string;country:'US'}
type Price={quoteId:string;rateId:string|null;expiresAt:string;estimateOnly?:boolean;shippingPrice:{amountMinor:number;currency:string}|null}
const props=defineProps<{cartId:string;cartRevision:string;destination:Destination;storefrontToken:string;djangoBaseUrl?:string}>()
const emit=defineEmits<{selected:[value:{quote_id:string;rate_id:string;amount_minor:number;currency:string}];addressRequired:[]}>()
const quote=ref<Price|null>(null),pending=ref(false),error=ref('')
const destinationMode=computed(() => props.destination.line1&&props.destination.city&&props.destination.state?'address':'zip')
const fingerprint=computed(()=>JSON.stringify([props.cartId,props.cartRevision,props.destination,props.storefrontToken]))
const price=computed(()=>quote.value?.shippingPrice?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(quote.value.shippingPrice.amountMinor/100):'—')
let controller:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined,mounted=false
async function calculate(){
 controller?.abort();controller=new AbortController();const signal=controller.signal,snapshot=fingerprint.value
 pending.value=true;error.value='';quote.value=null
 const headers={Authorization:'Bearer '+props.storefrontToken},destination=destinationMode.value==='zip'?{postalCode:props.destination.postalCode,country:'US'}:props.destination
 try{
  const result=await $fetch<Price>((props.djangoBaseUrl || '')+'/api/v1/checkout/shipping-quotes/',{method:'POST',headers,body:{cart_id:props.cartId,destination,destination_mode:destinationMode.value},signal,timeout:35000})
  if(signal.aborted || fingerprint.value!==snapshot)return
  quote.value=result
  if(!result.shippingPrice){error.value='A custom shipping quote is needed.';return}
  if(result.estimateOnly){emit('addressRequired');return}
  if(!result.rateId || Date.parse(result.expiresAt)<=Date.now())throw new Error('Expired shipping quote')
  // This saves the quoted shipping selection, not payment or a label purchase.
  const selected=await $fetch<{quote_id:string;rate_id:string;amount_minor:number;currency:string}>((props.djangoBaseUrl || '')+'/api/v1/checkout/shipping-selection/',{method:'POST',headers,body:{cart_id:props.cartId,destination:props.destination,quote_id:result.quoteId,rate_id:result.rateId},signal,timeout:35000})
  if(!signal.aborted&&fingerprint.value===snapshot)emit('selected',selected)
 }catch(cause){if(!signal.aborted){quote.value=null;const code=(cause as {data?:{code?:string}}).data?.code;error.value=code==='full_address_required'?'Enter the complete shipping address.':'Shipping could not be calculated. Please retry or request a quote.';if(code==='full_address_required')emit('addressRequired')}}
 finally{if(controller?.signal===signal)pending.value=false}
}
function schedule(){controller?.abort();clearTimeout(timer);quote.value=null;error.value='';pending.value=false;if(mounted&&props.storefrontToken&&/^\d{5}(?:-\d{4})?$/.test(props.destination.postalCode))timer=setTimeout(()=>void calculate(),400)}
watch(fingerprint,schedule)
onMounted(()=>{mounted=true;schedule()})
onBeforeUnmount(()=>{controller?.abort();clearTimeout(timer)})
</script>

<template>
 <div class="grid gap-2" aria-live="polite">
  <div class="flex items-center justify-between gap-3"><span>Shipping</span><strong class="tabular-nums">{{pending?'Calculating…':price}}</strong></div>
  <p v-if="quote?.estimateOnly" class="text-xs text-muted">Estimate · complete the shipping address to confirm.</p>
  <p v-if="error" role="alert" class="text-sm text-red-600">{{error}}</p>
  <UButton v-if="error" variant="outline" :disabled="pending" @click="calculate">Retry shipping calculation</UButton>
 </div>
</template>
