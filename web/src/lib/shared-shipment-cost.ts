type SharedShipmentCostInput = {
  orderId?: unknown
  memberIds?: unknown
  totalCost?: unknown
  allocatedCost?: unknown
}

function uniqueMemberIds(value: unknown) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map((entry) => String(entry || "").trim()).filter(Boolean))]
}

function optionalMoney(value: unknown) {
  if (value === null || value === undefined || value === "") return null
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 ? amount : null
}

export function sharedShipmentCostDetails(input: SharedShipmentCostInput) {
  const memberIds = uniqueMemberIds(input.memberIds)
  const orderId = String(input.orderId || "").trim()
  const orderCount = memberIds.length
  const isShared = orderCount > 1
  const totalCost = optionalMoney(input.totalCost)
  const explicitAllocation = optionalMoney(input.allocatedCost)
  const matchedIndex = memberIds.indexOf(orderId)
  const orderIndex = matchedIndex >= 0 ? matchedIndex : 0
  let allocatedCost = explicitAllocation

  if (isShared && totalCost !== null) {
    const totalCents = Math.round(totalCost * 100)
    allocatedCost = (Math.floor(totalCents / orderCount) + (orderIndex < totalCents % orderCount ? 1 : 0)) / 100
  }

  return {
    isShared,
    memberIds,
    orderCount,
    orderIndex,
    totalCost,
    allocatedCost,
  }
}
