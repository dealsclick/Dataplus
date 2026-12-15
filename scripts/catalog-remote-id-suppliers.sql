-- psql -X -Atq -v ON_ERROR_STOP=1 -f scripts/catalog-remote-id-suppliers.sql
begin isolation level repeatable read read only;
set local statement_timeout='12min';set local lock_timeout='1200ms';set local max_parallel_workers_per_gather=0;
set local temp_file_limit='64MB';
select json_build_array('start',now());
COPY (select json_build_array('s',product_id,coalesce(nullif(trim(supplier_code),''),nullif(trim(supplier),'')))::text
  from products)
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
select json_build_array('end',clock_timestamp()); rollback;
