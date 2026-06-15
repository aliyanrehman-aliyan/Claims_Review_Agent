update ag_claims_review.review_reports
set report_status = 'failed'
where report_status = 'mock';

alter table ag_claims_review.review_reports
  alter column report_status set default 'completed',
  drop constraint if exists review_reports_report_status_check,
  add constraint review_reports_report_status_check
    check (report_status in ('completed', 'failed'));
