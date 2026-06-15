create extension if not exists pgcrypto;

do $$
declare
  target_schema text;
begin
  foreach target_schema in array array['ag_claims_review_dev', 'ag_claims_review_test']
  loop
    execute format('create schema if not exists %I', target_schema);

    execute format('grant usage on schema %I to anon, authenticated, service_role', target_schema);
    execute format('grant all on all tables in schema %I to anon, authenticated, service_role', target_schema);
    execute format('grant all on all routines in schema %I to anon, authenticated, service_role', target_schema);
    execute format('grant all on all sequences in schema %I to anon, authenticated, service_role', target_schema);
    execute format('alter default privileges for role postgres in schema %I grant all on tables to anon, authenticated, service_role', target_schema);
    execute format('alter default privileges for role postgres in schema %I grant all on routines to anon, authenticated, service_role', target_schema);
    execute format('alter default privileges for role postgres in schema %I grant all on sequences to anon, authenticated, service_role', target_schema);

    execute format($sql$
      create or replace function %1$I.set_updated_at()
      returns trigger
      language plpgsql
      as $fn$
      begin
        new.updated_at = now();
        return new;
      end;
      $fn$
    $sql$, target_schema);

    execute format($sql$
      create table if not exists %1$I.projects (
        id uuid primary key default gen_random_uuid(),
        owner_id uuid references auth.users(id) on delete set null,
        created_by uuid references auth.users(id) on delete set null,
        name text not null,
        website_url text,
        industry text not null default '',
        target_country text not null default '',
        compliance_strictness text not null default 'Balanced'
          constraint projects_compliance_strictness_check check (compliance_strictness = any (array['Balanced'::text, 'Conservative'::text, 'Strict'::text, 'Regulated'::text])),
        default_review_scope text not null default 'Full compliance review',
        auto_save_reviews boolean not null default true,
        include_ai_suggestions boolean not null default true,
        preferred_report_format text not null default 'Structured report',
        review_sensitivity text not null default 'Balanced'
          constraint projects_review_sensitivity_check check (review_sensitivity = any (array['Balanced'::text, 'Conservative'::text, 'Strict'::text])),
        review_preferences jsonb not null default '{}'::jsonb,
        settings_metadata jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $sql$, target_schema);

    execute format($sql$
      create table if not exists %1$I.review_assets (
        id uuid primary key default gen_random_uuid(),
        project_id uuid not null references %1$I.projects(id) on delete cascade,
        submitted_by uuid references auth.users(id) on delete set null,
        asset_type text not null constraint review_assets_asset_type_check check (asset_type = any (array['text'::text, 'url'::text, 'document'::text, 'image'::text])),
        input_method text not null constraint review_assets_input_method_check check (input_method = any (array['paste_text'::text, 'webpage_url'::text, 'upload_document'::text, 'upload_image'::text])),
        title text,
        original_text text,
        source_url text,
        storage_bucket text,
        storage_path text,
        public_url text,
        file_name text,
        file_extension text,
        mime_type text,
        file_size bigint,
        metadata jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        constraint review_assets_content_check check (
          (asset_type = 'text'::text and original_text is not null)
          or (asset_type = 'url'::text and source_url is not null)
          or (asset_type = any (array['document'::text, 'image'::text]) and storage_path is not null)
        )
      )
    $sql$, target_schema);

    execute format($sql$
      create table if not exists %1$I.review_reports (
        id uuid primary key default gen_random_uuid(),
        project_id uuid not null references %1$I.projects(id) on delete cascade,
        asset_id uuid references %1$I.review_assets(id) on delete set null,
        compliance_score integer not null default 0 constraint review_reports_compliance_score_check check (compliance_score >= 0 and compliance_score <= 100),
        risk_level text not null default 'Medium' constraint review_reports_risk_level_check check (risk_level = any (array['Safe'::text, 'Medium'::text, 'High'::text])),
        detected_issues jsonb not null default '[]'::jsonb,
        missing_disclosures jsonb not null default '[]'::jsonb,
        risky_claims jsonb not null default '[]'::jsonb,
        prohibited_words jsonb not null default '[]'::jsonb,
        recommendations jsonb not null default '[]'::jsonb,
        ai_response jsonb not null default '{}'::jsonb,
        report_status text not null default 'mock'::text constraint review_reports_report_status_check check (report_status = any (array['mock'::text, 'completed'::text, 'failed'::text])),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    $sql$, target_schema);

    execute format('create index if not exists idx_review_assets_project_id on %I.review_assets(project_id)', target_schema);
    execute format('create index if not exists idx_review_assets_asset_type on %I.review_assets(asset_type)', target_schema);
    execute format('create index if not exists idx_review_assets_created_at on %I.review_assets(created_at desc)', target_schema);
    execute format('create index if not exists idx_review_reports_project_id on %I.review_reports(project_id)', target_schema);
    execute format('create index if not exists idx_review_reports_asset_id on %I.review_reports(asset_id)', target_schema);
    execute format('create index if not exists idx_review_reports_risk_level on %I.review_reports(risk_level)', target_schema);
    execute format('create index if not exists idx_review_reports_created_at on %I.review_reports(created_at desc)', target_schema);

    execute format('drop trigger if exists set_projects_updated_at on %I.projects', target_schema);
    execute format('create trigger set_projects_updated_at before update on %I.projects for each row execute function %I.set_updated_at()', target_schema, target_schema);
    execute format('drop trigger if exists set_review_assets_updated_at on %I.review_assets', target_schema);
    execute format('create trigger set_review_assets_updated_at before update on %I.review_assets for each row execute function %I.set_updated_at()', target_schema, target_schema);
    execute format('drop trigger if exists set_review_reports_updated_at on %I.review_reports', target_schema);
    execute format('create trigger set_review_reports_updated_at before update on %I.review_reports for each row execute function %I.set_updated_at()', target_schema, target_schema);

    execute format($sql$
      create or replace view %1$I.analytics_summary as
      select
        p.id as project_id,
        p.name as project_name,
        count(r.id)::integer as total_reviews,
        coalesce(round(avg(r.compliance_score))::integer, 0) as average_compliance_score,
        count(r.id) filter (where r.risk_level = 'High')::integer as high_risk_reviews,
        count(r.id) filter (where r.risk_level = 'Medium')::integer as medium_risk_reviews,
        count(r.id) filter (where r.risk_level = 'Safe')::integer as safe_reviews,
        coalesce(sum(jsonb_array_length(r.detected_issues)), 0)::integer as total_detected_issues,
        coalesce(sum(jsonb_array_length(r.missing_disclosures)), 0)::integer as total_missing_disclosures,
        coalesce(sum(jsonb_array_length(r.prohibited_words)), 0)::integer as total_prohibited_words,
        max(r.created_at) as last_review_at
      from %1$I.projects p
      left join %1$I.review_reports r on r.project_id = p.id
      group by p.id, p.name
    $sql$, target_schema);

    execute format('grant all on all tables in schema %I to anon, authenticated, service_role', target_schema);
    execute format('grant all on all routines in schema %I to anon, authenticated, service_role', target_schema);
    execute format('grant all on all sequences in schema %I to anon, authenticated, service_role', target_schema);

    execute format('alter table %I.projects enable row level security', target_schema);
    execute format('alter table %I.review_assets enable row level security', target_schema);
    execute format('alter table %I.review_reports enable row level security', target_schema);

    execute format('drop policy if exists "Temporary dashboard read projects" on %I.projects', target_schema);
    execute format('create policy "Temporary dashboard read projects" on %I.projects for select to anon, authenticated using (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard insert projects" on %I.projects', target_schema);
    execute format('create policy "Temporary dashboard insert projects" on %I.projects for insert to anon, authenticated with check (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard update projects" on %I.projects', target_schema);
    execute format('create policy "Temporary dashboard update projects" on %I.projects for update to anon, authenticated using (true) with check (true)', target_schema);

    execute format('drop policy if exists "Temporary dashboard read review assets" on %I.review_assets', target_schema);
    execute format('create policy "Temporary dashboard read review assets" on %I.review_assets for select to anon, authenticated using (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard insert review assets" on %I.review_assets', target_schema);
    execute format('create policy "Temporary dashboard insert review assets" on %I.review_assets for insert to anon, authenticated with check (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard update review assets" on %I.review_assets', target_schema);
    execute format('create policy "Temporary dashboard update review assets" on %I.review_assets for update to anon, authenticated using (true) with check (true)', target_schema);

    execute format('drop policy if exists "Temporary dashboard read review reports" on %I.review_reports', target_schema);
    execute format('create policy "Temporary dashboard read review reports" on %I.review_reports for select to anon, authenticated using (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard insert review reports" on %I.review_reports', target_schema);
    execute format('create policy "Temporary dashboard insert review reports" on %I.review_reports for insert to anon, authenticated with check (true)', target_schema);
    execute format('drop policy if exists "Temporary dashboard update review reports" on %I.review_reports', target_schema);
    execute format('create policy "Temporary dashboard update review reports" on %I.review_reports for update to anon, authenticated using (true) with check (true)', target_schema);
  end loop;
end $$;
