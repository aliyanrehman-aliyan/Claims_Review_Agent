# Project Context

## Project Overview

Compliance & Claims Review Agent is a Vite/React application for reviewing customer marketing claims, disclosures, testimonials, documents, images, and webpages. The project reuses the existing application shell, sidebar, cards, modals, compact spacing, and routing style from the previous app while shifting the product purpose to compliance review.

This phase is frontend-focused. Existing Supabase environment variables remain in place, and frontend Supabase references should target the schema `ag_claims_review`.

## Current Navigation

- Customer Workspace
- Analytics
- Settings

Customer Workspace opens the Compliance Review Center. Retired workflow pages are no longer part of the visible sidebar.

Projects is a listing-only page. Users can view and select existing projects there, but project creation is not available from Projects.

## Main User Journey

1. Select an existing review project from Projects.
2. Configure compliance settings in Settings.
3. Open the Compliance Review Center.
4. Submit text, a document upload, an image upload, or a webpage URL.
5. Click Review. The frontend invokes the `review-compliance-claims` Supabase Edge Function.
6. Inspect the structured Compliance Report.
7. Saved review results appear in Analytics for the selected project.

## Pages

### Customer Workspace

The Customer Workspace is now the Compliance Review Center. It supports:

- Paste Text
- Upload Document
- Upload Image
- Enter Webpage URL

The report UI is powered by the `review-compliance-claims` Supabase Edge Function and includes:

- Compliance Score
- Risk Level
- Detected Issues
- Missing Disclosures
- Risky Claims
- Prohibited Language
- Safe Areas
- Recommended Safer Text
- Corrected / Improved Version
- Final Summary
- AI Recommendations

### Analytics

Analytics reads saved review reports and assets from the `ag_claims_review` schema for the currently selected project only. It includes:

- Total Reviews
- Average Compliance Score
- High Risk Reviews
- Medium Risk Reviews
- Safe Reviews
- Total Issues Found
- Compliance Trend
- Most Common Violations
- Review History
- Risk Distribution

If no project is selected, Analytics asks the user to select a project. If the selected project has no saved reviews yet, Analytics shows zero-value metrics and empty states.

### Settings

Settings remains a two-step flow:

1. Business Profile: welcome and agent introduction only.
2. Compliance Configuration: review project name, industry, target country, compliance strictness, optional website URL, and optional review notes.

The existing Thank You modal remains after save.

The AI review context should come from industry, target country, compliance strictness, and optional review notes. Customer-provided restricted-word or required-disclaimer settings are no longer part of project configuration.

## Supabase Direction

- Keep existing `.env.local` variables.
- Frontend Supabase client targets `ag_claims_review`.
- OpenAI runs only inside the `review-compliance-claims` Supabase Edge Function using `OPENAI_API_KEY` from Supabase secrets.
- Customer Workspace saves submitted assets to `review_assets`, calls the Edge Function, then saves completed reports to `review_reports`.
- Future backend tables should be designed around compliance review concepts such as review projects, review requests, review reports, detected issues, disclosures, risky claims, prohibited terms, recommendations, review preferences, and audit history.
- Do not expose service role keys or AI provider keys in frontend code.

## Future Backend Model Concepts

Suggested future records:

- `projects`
- `review_requests`
- `review_reports`
- `review_issues`
- `required_disclosures`
- `prohibited_terms`
- `review_preferences`
- `review_assets`

## Skill

Use `skills/compliance-review.md` as the reusable prompt foundation for future OpenAI-powered compliance analysis.
