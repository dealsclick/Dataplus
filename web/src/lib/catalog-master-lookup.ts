export async function findCatalogMaster(value: string, signal: AbortSignal) {
  const sku = value.trim()
  if (!/^DP[1-9]\d{4,}$/i.test(sku)) return null

  const response = await fetch(
    `/api/catalog/master-products/${encodeURIComponent(sku)}/lookup`, { signal },
  )
  if ([401, 403, 404, 409].includes(response.status)) return null
  if (!response.ok) throw new Error("Unable to look up the master SKU.")
  const result: { master: { masterSku: string; primarySku: string; title?: string | null } | null } = await response.json()
  return result.master
}
