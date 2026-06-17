do $$
declare
  target_schema text;
begin
  foreach target_schema in array array['ag_claims_review', 'ag_claims_review_dev', 'ag_claims_review_test']
  loop
    execute format($sql$
      create table if not exists %1$I.monitoring_jobs (
        id uuid primary key default gen_random_uuid(),
        project_id uuid not null references %1$I.projects(id) on delete cascade,
        created_by uuid references auth.users(id) on delete set null,
        website_url text not null,
        review_frequency text not null default 'monthly'
          constraint monitoring_jobs_review_frequency_check check (review_frequency in ('weekly', 'monthly')),
        pages_to_monitor text not null default '',
        report_delivery_preference text not null default 'dashboard',
        storage_bucket text,
        storage_path text,
        public_url text,
        file_name text,
        file_extension text,
        mime_type text,
        file_size bigint,
        status text not null default 'active'
          constraint monitoring_jobs_status_check check (status in ('active', 'paused', 'failed')),
        last_run_at timestamptz,
        next_run_at timestamptz,
        metadata jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $sql$, target_schema);

    execute format($sql$
      create table if not exists %1$I.monthly_reports (
        id uuid primary key default gen_random_uuid(),
        monitoring_job_id uuid not null references %1$I.monitoring_jobs(id) on delete cascade,
        project_id uuid not null references %1$I.projects(id) on delete cascade,
        report_month date not null,
        monthly_compliance_score integer not null default 0
          constraint monthly_reports_score_check check (monthly_compliance_score between 0 and 100),
        risk_trend text not null default 'Not enough history',
        common_issues_found jsonb not null default '[]'::jsonb,
        repeated_claims_disclosure_problems jsonb not null default '[]'::jsonb,
        recommended_actions_next_month jsonb not null default '[]'::jsonb,
        summary text not null default '',
        ai_response jsonb not null default '{}'::jsonb,
        report_status text not null default 'completed'
          constraint monthly_reports_status_check check (report_status in ('completed', 'failed')),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        constraint monthly_reports_job_month_key unique (monitoring_job_id, report_month)
      )
    $sql$, target_schema);

    execute format('create index if not exists idx_monitoring_jobs_project_id on %I.monitoring_jobs(project_id)', target_schema);
    execute format('create index if not exists idx_monitoring_jobs_status on %I.monitoring_jobs(status)', target_schema);
    execute format('create index if not exists idx_monitoring_jobs_next_run_at on %I.monitoring_jobs(next_run_at)', target_schema);
    execute format('create index if not exists idx_monthly_reports_project_id on %I.monthly_reports(project_id)', target_schema);
    execute format('create index if not exists idx_monthly_reports_monitoring_job_id on %I.monthly_reports(monitoring_job_id)', target_schema);
    execute format('create index if not exists idx_monthly_reports_report_month on %I.monthly_reports(report_month desc)', target_schema);

    execute format('drop trigger if exists set_monitoring_jobs_updated_at on %I.monitoring_jobs', target_schema);
    execute format('create trigger set_monitoring_jobs_updated_at before update on %I.monitoring_jobs for each row execute function %I.set_updated_at()', target_schema, target_schema);
    execute format('drop trigger if exists set_monthly_reports_updated_at on %I.monthly_reports', target_schema);
    execute format('create trigger set_monthly_reports_updated_at before update on %I.monthly_reports for each row execute function %I.set_updated_at()', target_schema, target_schema);

    execute format('grant all on all tables in schema %I to anon, authenticated, service_role', target_schema);
    execute format('grant all on all sequences in schema %I to anon, authenticated, service_role', target_schema);

    execute format('alter table %I.monitoring_jobs enable row level security', target_schema);
    execute format('alter table %I.monthly_reports enable row level security', target_schema);

    execute format('drop policy if exists "Temporary dashboard read monitoring jobs" on %I.monitoring_jobs', target_schema);
    execute format('create policy "Temporary dashboard read monitoring jobs" on %I.monitoring_jobs for select to anon, authenticated using (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard insert monitoring jobs" on %I.monitoring_jobs', target_schema);
    execute format('create policy "Temporary dashboard insert monitoring jobs" on %I.monitoring_jobs for insert to anon, authenticated with check (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard update monitoring jobs" on %I.monitoring_jobs', target_schema);
    execute format('create policy "Temporary dashboard update monitoring jobs" on %I.monitoring_jobs for update to anon, authenticated using (true) with check (true)', target_schema);

    execute format('drop policy if exists "Temporary dashboard read monthly reports" on %I.monthly_reports', target_schema);
    execute format('create policy "Temporary dashboard read monthly reports" on %I.monthly_reports for select to anon, authenticated using (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard insert monthly reports" on %I.monthly_reports', target_schema);
    execute format('create policy "Temporary dashboard insert monthly reports" on %I.monthly_reports for insert to anon, authenticated with check (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard update monthly reports" on %I.monthly_reports', target_schema);
    execute format('create policy "Temporary dashboard update monthly reports" on %I.monthly_reports for update to anon, authenticated using (true) with check (true)', target_schema);
  end loop;
end $$;
