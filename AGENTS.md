# AGENTS.md - Compliance & Claims Review Agent

## Project Overview

Compliance & Claims Review Agent is a Vite/React application for reviewing customer claims, disclosures, testimonials, documents, images, and webpages. The app keeps the existing UI shell, routing style, components, and compact dashboard design while presenting a dedicated compliance review workflow.

Main app root:

`C:\Users\Aliyan Rehman\Desktop\Compliance & Claims Review Agent`

If unsure about context, first confirm the working directory and inspect `package.json`, `App.tsx`, `supabaseClient.ts`, and `project_context.md`.

---

## Working Style

- Work only on the exact task requested.
- Make minimal surgical changes only.
- Do not touch unrelated files, pages, routes, database schema, Edge Functions, or UI.
- Inspect first, then explain the plan before editing unless the user clearly says "apply now".
- Before editing, list the exact files that will change.
- Do not rewrite full files unless necessary.
- Do not refactor unrelated code.
- Do not create tests unless explicitly asked.
- Do not add extra nice-to-have changes.
- Do not redesign unrelated UI or change existing functionality.
- Do not run repeated commands without a reason.
- Use PowerShell on Windows.
- Do not use Bash on Windows.
- Run `npm run build` only when asked or after important changes.
- Do not claim a fix is complete unless it has been verified or clearly state what was not verified.

---

## Approval Workflow

For most tasks, follow this flow:

1. Inspect only.
2. Report:
   - root cause or critique
   - exact files involved
   - minimal patch plan
   - risks
3. Ask for approval.
4. Apply only the approved patch.
5. Verify only what is appropriate for the requested change.
6. Stop after a short summary.

Do not start editing immediately unless the user clearly says "apply now" or the task is explicitly a direct file creation/edit request.

---

## Tech Stack

- React 19
- TypeScript
- Vite
- Supabase JavaScript client
- Supabase Database target schema `ag_claims_review`
- Lucide React icons
- Recharts if charts are needed

---

## Important Files

- `App.tsx` - main routing, project selection, shared loading, save handlers.
- `supabaseClient.ts` - Supabase client configuration. It should target `ag_claims_review`.
- `types.ts` - shared frontend types.
- `pages/Settings.tsx` - three-step compliance settings flow.
- `pages/ComplianceReviewCenter.tsx` - Compliance Review Center.
- `pages/Analytics.tsx` - mock compliance analytics.
- `pages/Projects.tsx` - project list and project modal.
- `skills/compliance-review.md` - reusable future AI compliance review instructions.
- `.env.local` - local environment variables. Never print or expose secret values.

---

## Protected App Structure

The left-side app structure must remain:

- Customer Workspace
- Analytics
- Settings

Do not add removed sidebar pages back unless explicitly asked.
Do not remove or rename these main sections unless explicitly asked.
Do not change existing routes unless the task is specifically about routing.

---

## Supabase Rules

- Keep existing `.env.local` values.
- Frontend must use `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Frontend Supabase references should target schema `ag_claims_review`.
- Future data models should use compliance review concepts:
  - projects
  - review_requests
  - review_reports
  - review_issues
  - required_disclosures
  - prohibited_terms
  - review_channels
  - review_assets
- Do not expose service role keys or AI provider keys in frontend code.
- Use migrations for schema changes only when a schema change is explicitly required.

---

## UI Rules

- Keep UI consistent with the existing design system.
- Use compact spacing where the existing screen already does.
- Do not redesign pages while fixing logic.
- Do not alter unrelated layouts, colors, cards, typography, or navigation.
- Do not add explanatory in-app text unless explicitly requested.
- Keep Customer Workspace, Analytics, and Settings behavior stable.

---

## Command Rules

- Use PowerShell commands.
- Prefer `rg` and `rg --files` for searching.
- Do not run destructive commands.
- Do not run deployment commands unless explicitly asked.
- Run `npm run build` only when asked or after important changes.
- If build is run, report whether it passed and mention only relevant warnings.

---

## Response Format For Codex

For inspection or planned work, respond with:

1. Root cause / critique
2. Exact files involved
3. Minimal patch plan
4. Risks
5. Ask for approval

For completed patch work, respond with:

1. Files changed
2. Exact changes made
3. Verification result
4. Anything not done

Keep responses short, practical, and focused on the requested task.
