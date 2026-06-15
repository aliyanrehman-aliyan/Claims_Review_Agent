create schema if not exists ag_claims_review;

create extension if not exists pgcrypto;

grant usage on schema ag_claims_review to anon, authenticated, service_role;
grant all on all tables in schema ag_claims_review to anon, authenticated, service_role;
grant all on all routines in schema ag_claims_review to anon, authenticated, service_role;
grant all on all sequences in schema ag_claims_review to anon, authenticated, service_role;

alter default privileges for role postgres in schema ag_claims_review grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema ag_claims_review grant all on routines to anon, authenticated, service_role;
alter default privileges for role postgres in schema ag_claims_review grant all on sequences to anon, authenticated, service_role;

create or replace function ag_claims_review.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists ag_claims_review.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  name text not null,
  website_url text,
  industry text not null default '',
  target_country text not null default '',
  compliance_strictness text not null default 'Balanced'
    check (compliance_strictness in ('Balanced', 'Conservative', 'Strict', 'Regulated')),
  default_review_scope text not null default 'Full compliance review',
  auto_save_reviews boolean not null default true,
  include_ai_suggestions boolean not null default true,
  preferred_report_format text not null default 'Structured report',
  review_sensitivity text not null default 'Balanced'
    check (review_sensitivity in ('Balanced', 'Conservative', 'Strict')),
  review_preferences jsonb not null default '{}'::jsonb,
  settings_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_projects_updated_at on ag_claims_review.projects;
create trigger set_projects_updated_at
before update on ag_claims_review.projects
for each row execute function ag_claims_review.set_updated_at();

create table if not exists ag_claims_review.review_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references ag_claims_review.projects(id) on delete cascade,
  submitted_by uuid references auth.users(id) on delete set null,
  asset_type text not null check (asset_type in ('text', 'url', 'document', 'image')),
  input_method text not null check (input_method in ('paste_text', 'webpage_url', 'upload_document', 'upload_image')),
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
    (asset_type = 'text' and original_text is not null)
    or (asset_type = 'url' and source_url is not null)
    or (asset_type in ('document', 'image') and storage_path is not null)
  )
);

create index if not exists idx_review_assets_project_id on ag_claims_review.review_assets(project_id);
create index if not exists idx_review_assets_asset_type on ag_claims_review.review_assets(asset_type);
create index if not exists idx_review_assets_created_at on ag_claims_review.review_assets(created_at desc);

drop trigger if exists set_review_assets_updated_at on ag_claims_review.review_assets;
create trigger set_review_assets_updated_at
before update on ag_claims_review.review_assets
for each row execute function ag_claims_review.set_updated_at();

create table if not exists ag_claims_review.review_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references ag_claims_review.projects(id) on delete cascade,
  asset_id uuid references ag_claims_review.review_assets(id) on delete set null,
  compliance_score integer not null default 0 check (compliance_score between 0 and 100),
  risk_level text not null default 'Medium' check (risk_level in ('Safe', 'Medium', 'High')),
  detected_issues jsonb not null default '[]'::jsonb,
  missing_disclosures jsonb not null default '[]'::jsonb,
  risky_claims jsonb not null default '[]'::jsonb,
  prohibited_words jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  ai_response jsonb not null default '{}'::jsonb,
  report_status text not null default 'completed' check (report_status in ('completed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_review_reports_project_id on ag_claims_review.review_reports(project_id);
create index if not exists idx_review_reports_asset_id on ag_claims_review.review_reports(asset_id);
create index if not exists idx_review_reports_risk_level on ag_claims_review.review_reports(risk_level);
create index if not exists idx_review_reports_created_at on ag_claims_review.review_reports(created_at desc);

drop trigger if exists set_review_reports_updated_at on ag_claims_review.review_reports;
create trigger set_review_reports_updated_at
before update on ag_claims_review.review_reports
for each row execute function ag_claims_review.set_updated_at();

create or replace view ag_claims_review.analytics_summary as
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
from ag_claims_review.projects p
left join ag_claims_review.review_reports r on r.project_id = p.id
group by p.id, p.name;

grant select on ag_claims_review.analytics_summary to anon, authenticated, service_role;

alter table ag_claims_review.projects enable row level security;
alter table ag_claims_review.review_assets enable row level security;
alter table ag_claims_review.review_reports enable row level security;

drop policy if exists "Temporary dashboard read projects" on ag_claims_review.projects;
create policy "Temporary dashboard read projects"
on ag_claims_review.projects for select
to anon, authenticated
using (true);

drop policy if exists "Temporary dashboard insert projects" on ag_claims_review.projects;
create policy "Temporary dashboard insert projects"
on ag_claims_review.projects for insert
to anon, authenticated
with check (true);

drop policy if exists "Temporary dashboard update projects" on ag_claims_review.projects;
create policy "Temporary dashboard update projects"
on ag_claims_review.projects for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Temporary dashboard read review assets" on ag_claims_review.review_assets;
create policy "Temporary dashboard read review assets"
on ag_claims_review.review_assets for select
to anon, authenticated
using (true);

drop policy if exists "Temporary dashboard insert review assets" on ag_claims_review.review_assets;
create policy "Temporary dashboard insert review assets"
on ag_claims_review.review_assets for insert
to anon, authenticated
with check (true);

drop policy if exists "Temporary dashboard update review assets" on ag_claims_review.review_assets;
create policy "Temporary dashboard update review assets"
on ag_claims_review.review_assets for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Temporary dashboard read review reports" on ag_claims_review.review_reports;
create policy "Temporary dashboard read review reports"
on ag_claims_review.review_reports for select
to anon, authenticated
using (true);

drop policy if exists "Temporary dashboard insert review reports" on ag_claims_review.review_reports;
create policy "Temporary dashboard insert review reports"
on ag_claims_review.review_reports for insert
to anon, authenticated
with check (true);

drop policy if exists "Temporary dashboard update review reports" on ag_claims_review.review_reports;
create policy "Temporary dashboard update review reports"
on ag_claims_review.review_reports for update
to anon, authenticated
using (true)
with check (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'claims-review-assets',
  'claims-review-assets',
  true,
  20971520,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Claims review assets public read" on storage.objects;
create policy "Claims review assets public read"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'claims-review-assets');

drop policy if exists "Claims review assets upload" on storage.objects;
create policy "Claims review assets upload"
on storage.objects for insert
to anon, authenticated
with check (bucket_id = 'claims-review-assets');

drop policy if exists "Claims review assets update" on storage.objects;
create policy "Claims review assets update"
on storage.objects for update
to anon, authenticated
using (bucket_id = 'claims-review-assets')
with check (bucket_id = 'claims-review-assets');
