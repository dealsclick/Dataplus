import { useState } from "react"
import { BookOpen, ExternalLink } from "lucide-react"
import reference from "../../../docs/shipping-services/freight-reference.json"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export const freightClasses=reference.classes
type PackedUnit={weight:string;length:string;width:string;height:string;weightUnit:string;dimensionUnit:string}
export function ShippingFreightGuide({ selectedClass, parcel, pallets }: {selectedClass:string;parcel:PackedUnit;pallets:string}) {
 const [open,setOpen]=useState(false),selected=freightClasses.find(row=>row.value===selectedClass)
 const weight=Number(parcel.weight)*({lb:1,oz:1/16,kg:2.20462262185,g:0.00220462262185}[parcel.weightUnit] || 0)
 const volume=['length','width','height'].reduce((value,key)=>value*Number(parcel[key as keyof PackedUnit])/(parcel.dimensionUnit==='cm'?2.54:1),1)/1728
 const density=Number(pallets)===1 && weight>0 && volume>0 && Number.isFinite(weight/volume)?weight/volume:null
 return (
  <div className="grid min-w-0 gap-2 rounded-lg border p-3">
   <p className="text-sm font-medium">{selected ? 'Class '+selected.value+' · '+selected.meaning : 'Choose the confirmed class for this commodity and packaging.'}</p>
   {density!==null && <p className="text-xs text-muted-foreground">Packed density: {density.toLocaleString(undefined,{maximumFractionDigits:2})} lb/ft³. Include the pallet and packaging in these measurements.</p>}
   {Number(pallets)>1 && <p className="text-xs text-muted-foreground">Measure density for each handling unit. Separate mixed-class groups before requesting rates.</p>}
   <p className="text-xs text-muted-foreground">Class describes density, handling, stowability and liability. The density ranges apply only to NMFC items using the full-density scale; confirm the applicable item or carrier contract.</p>
   <Button type="button" size="sm" variant="outline" className="h-auto max-w-full justify-self-start whitespace-normal text-left" onClick={()=>setOpen(true)}>
    <BookOpen className="size-4" />Class meanings & Echo requirements
   </Button>
   <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent className="flex max-h-[92dvh] min-w-0 flex-col overflow-hidden sm:max-w-3xl">
     <DialogHeader>
      <DialogTitle>Freight class and Echo reference</DialogTitle>
      <DialogDescription>Reviewed {reference.version}. Guidance for shipment preparation and product mapping.</DialogDescription>
     </DialogHeader>
     <ScrollArea className="h-[65dvh] min-h-0 max-h-[calc(92dvh-9rem)]">
      <div className="grid min-w-0 gap-5 pr-3">
       <p className="text-sm">{reference.classificationMeaning}</p>
       <Table>
        <TableHeader><TableRow><TableHead className="w-20">Class</TableHead><TableHead className="whitespace-normal">Full-density reference / meaning</TableHead></TableRow></TableHeader>
        <TableBody>{freightClasses.map(row=><TableRow key={row.value}><TableCell className="align-top font-medium">{row.value}</TableCell><TableCell className="whitespace-normal">{row.meaning}</TableCell></TableRow>)}</TableBody>
       </Table>
       <p className="text-xs text-muted-foreground">{reference.densityQualification}</p>
       <div>
        <h3 className="mb-2 text-sm font-medium">Measurements</h3>
        <p className="break-words text-xs text-muted-foreground">{reference.densityFormula}. {reference.measurementNote}</p>
       </div>
       <div>
        <h3 className="mb-2 text-sm font-medium">Successful Echo rate requests</h3>
        <ul className="grid list-disc gap-2 pl-5 text-xs text-muted-foreground">{reference.echoRequirements.map(item=><li key={item}>{item}</li>)}</ul>
       </div>
       <div>
        <h3 className="mb-2 text-sm font-medium">Mapping products and categories</h3>
        <ul className="grid list-disc gap-2 pl-5 text-xs text-muted-foreground">{reference.productMapping.map(item=><li key={item}>{item}</li>)}</ul>
       </div>
       <div className="grid gap-2">
        <h3 className="text-sm font-medium">Sources</h3>
        {reference.sources.map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 break-words text-xs text-primary underline">{source.title}<ExternalLink className="mt-0.5 size-3 shrink-0" /></a>)}
       </div>
      </div>
     </ScrollArea>
    </DialogContent>
   </Dialog>
  </div>
 )
}
