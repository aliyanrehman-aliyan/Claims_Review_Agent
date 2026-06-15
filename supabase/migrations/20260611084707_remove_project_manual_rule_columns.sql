alter table ag_claims_review.projects
  alter column website_url drop not null,
  drop column if exists restricted_words,
  drop column if exists required_disclaimers;
