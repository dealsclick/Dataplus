// Supply a sandbox token on stdin. Never place it in CLI arguments or a file.
const readline=require('node:readline');
const {createTaxJarClient,normalizeTaxCart}=require('../lib/taxjar-client');
if(process.stdin.isTTY)process.stdin.setRawMode(true);
const input=readline.createInterface({input:process.stdin,terminal:false});
input.once('line',async value=>{input.close();process.stdin.pause();try{
 const config={environment:'sandbox',token:value.trim(),nexusAddresses:[]},client=createTaxJarClient();
 const verified=await client.verify(config);
 const tax=await client.calculate(config,{cart:normalizeTaxCart({items:[{id:'sandbox-item',quantity:1,unitAmountMinor:10000}]}),from:{country:'US',state:'NY',postalCode:'10118',city:'New York',line1:'350 5th Ave'},to:{country:'US',state:'NY',postalCode:'10118',city:'New York',line1:'350 5th Ave'},shippingAmountMinor:800});
 console.log(JSON.stringify({sandboxVerified:verified.verified,environment:'sandbox',categoryCount:verified.categories.length,taxResponseValidated:true,hasNexus:tax.hasNexus,freightTaxable:tax.freightTaxable,calculationOnly:true,transactionsCreated:false}));
 }catch(error){console.error(JSON.stringify({sandboxVerified:false,error:error.message,transactionsCreated:false}));process.exitCode=1;}finally{if(process.stdin.isTTY)process.stdin.setRawMode(false);process.stdin.destroy();}});
