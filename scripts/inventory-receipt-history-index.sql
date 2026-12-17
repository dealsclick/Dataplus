-- Apply with psql outside a transaction before deploying the inventory receipt lookup.
create index concurrently if not exists inventory_ledger_receipt_sku_idx
  on entity_documents (lower(data->>'sku'))
  where collection = 'inventoryLedger'
    and data->>'type' in ('inbound_receipt', 'manual_receipt', 'po_receipt', 'po_receipt_extra', 'po_receipt_damaged');
