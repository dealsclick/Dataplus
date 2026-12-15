-- Optional read-only input for scripts/confirm-catalog-mpn.cjs. Use psql -X -Atq -v ON_ERROR_STOP=1.
begin isolation level repeatable read read only;
set local statement_timeout='12min';set local lock_timeout='1200ms';set local max_parallel_workers_per_gather=0;
set local temp_file_limit='64MB';
select json_build_array('start',now());
COPY (select json_build_array('t',product_id,left(title,320))::text
  from products where nullif(btrim(mfr_part_number),'') is not null)
  TO STDOUT WITH (FORMAT csv, delimiter E'\x02',quote E'\x01');
select json_build_array('end',clock_timestamp()); rollback;
