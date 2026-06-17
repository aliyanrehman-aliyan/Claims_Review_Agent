do $$
declare
  target_schema text;
begin
  foreach target_schema in array array['ag_claims_review', 'ag_claims_review_dev', 'ag_claims_review_test']
  loop
    execute format(
      'create index if not exists monitoring_jobs_created_by_idx on %I.monitoring_jobs (created_by)',
      target_schema
    );
  end loop;
end $$;
