-- psql -X -Atq -v ON_ERROR_STOP=1 -f scripts/catalog-remote-id-snapshot.sql
-- A single consistent snapshot without a catalog-wide join or server-side sort.
-- JSON escapes the control characters used as CSV delimiter and quote.
begin isolation level repeatable read read only;
set local statement_timeout='12min'; set local lock_timeout='1200ms'; set local max_parallel_workers_per_gather=0;
set local temp_file_limit='64MB';
select json_build_array('start',now());
select to_regclass('catalog_brand_aliases') is not null as has_registry \gset
\if :has_registry
select json_build_array('registry');
select json_build_array('alias',alias_key,master_key) from catalog_brand_aliases
  where tenant_id='organization-default' and company_id='linq-usa';
\endif
COPY (select json_build_array('s',master_id)::text
  from catalog_listing_shadows where tenant_id='organization-default')
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
COPY (select json_build_array('r',product_a_id,product_b_id,status)::text
  from catalog_master_match_reviews where tenant_id='organization-default')
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
COPY (select json_build_array('p',product_id,sku,barcode,mfr_part_number,brand,manufacturer,
    coalesce(nullif(trim(supplier_code),''),nullif(trim(supplier),'')),vendor_sku,uom,uom_qty)::text
  from products)
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
select json_build_array('phase','groups');
COPY (select json_build_array('g',master_id,master_sku,case when status='active' then 1 else 0 end)::text
  from catalog_master_products where tenant_id='organization-default')
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
select json_build_array('phase','members');
COPY (select json_build_array('m',product_id,master_id,is_primary::int,
    case when membership_status<>'confirmed' then 1
      when approved_by is null or approved_by not in ('system:catalog-remote-id-conversion','system:catalog-archived-remote-id-conversion','system:datadump-catalog-remote-id','system:catalog-product-remote-id') then 2
      when nullif(evidence->>'reviewReason','') is not null then 3 else 0 end)::text
  from catalog_master_members where tenant_id='organization-default')
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
select json_build_array('end',clock_timestamp());
rollback;
