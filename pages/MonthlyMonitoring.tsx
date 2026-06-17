import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Mail,
  PlayCircle,
  Upload
} from 'lucide-react';
import SectionInfo from '../components/SectionInfo';
import { supabase, supabaseSchema } from '../supabaseClient';
import { Project } from '../types';

interface MonthlyMonitoringProps {
  project: Project | null;
}

type ReviewFrequency = 'weekly' | 'monthly';

interface MonitoringJobRow {
  id: string;
  website_url: string;
  review_frequency: ReviewFrequency;
  pages_to_monitor: string | null;
  report_delivery_preference: string;
  status: string;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string;
}

interface MonthlyReportRow {
  id: string;
  report_month: string;
  monthly_compliance_score: number;
  risk_trend: string;
  common_issues_found: string[] | null;
  repeated_claims_disclosure_problems: string[] | null;
  recommended_actions_next_month: string[] | null;
  summary: string | null;
  created_at: string;
}

const STORAGE_BUCKET = 'claims-review-assets';
const FILE_ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const labelClass = 'text-[9px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1';
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 disabled:bg-slate-50 disabled:opacity-60';

const sanitizeFileName = (fileName: string) =>
  fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-');

const getNextRunAt = (frequency: ReviewFrequency) => {
  const next = new Date();
  next.setDate(next.getDate() + (frequency === 'weekly' ? 7 : 30));
  return next.toISOString();
};

const MonthlyMonitoring: React.FC<MonthlyMonitoringProps> = ({ project }) => {
  const [websiteUrl, setWebsiteUrl] = useState(project?.websiteUrl || '');
  const [reviewFrequency, setReviewFrequency] = useState<ReviewFrequency>('monthly');
  const [pagesToMonitor, setPagesToMonitor] = useState('');
  const [reportDeliveryPreference, setReportDeliveryPreference] = useState('Dashboard report');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [monitoringJobs, setMonitoringJobs] = useState<MonitoringJobRow[]>([]);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyReportRow[]>([]);

  const canSubmit = useMemo(() => Boolean(project?.id && websiteUrl.trim() && !isSaving), [project?.id, websiteUrl, isSaving]);

  const fetchMonitoringRecords = async () => {
    if (!project?.id) {
      setMonitoringJobs([]);
      setMonthlyReports([]);
      return;
    }

    setIsLoadingRecords(true);
    try {
      const [{ data: jobsData, error: jobsError }, { data: reportsData, error: reportsError }] = await Promise.all([
        supabase
          .from('monitoring_jobs')
          .select('id, website_url, review_frequency, pages_to_monitor, report_delivery_preference, status, last_run_at, next_run_at, created_at')
          .eq('project_id', project.id)
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('monthly_reports')
          .select('id, report_month, monthly_compliance_score, risk_trend, common_issues_found, repeated_claims_disclosure_problems, recommended_actions_next_month, summary, created_at')
          .eq('project_id', project.id)
          .order('report_month', { ascending: false })
          .limit(5)
      ]);

      if (jobsError) throw jobsError;
      if (reportsError) throw reportsError;

      setMonitoringJobs((jobsData || []) as MonitoringJobRow[]);
      setMonthlyReports((reportsData || []) as MonthlyReportRow[]);
    } catch (error: any) {
      setErrorMsg(error?.message || 'Failed to load monitoring records.');
    } finally {
      setIsLoadingRecords(false);
    }
  };

  useEffect(() => {
    setWebsiteUrl(project?.websiteUrl || '');
    setErrorMsg(null);
    setSuccessMsg(null);
    fetchMonitoringRecords();
  }, [project?.id]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = event.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'docx'].includes(extension)) {
      setSelectedFile(null);
      event.target.value = '';
      setErrorMsg('Please upload a PDF or DOCX file.');
      return;
    }

    setSelectedFile(file);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!project?.id) {
      setErrorMsg('Please select a project before setting up monitoring.');
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(websiteUrl.trim());
    } catch {
      setErrorMsg('Please enter a valid website URL.');
      return;
    }

    setIsSaving(true);

    try {
      let filePayload: Record<string, any> = {};

      if (selectedFile) {
        const extension = selectedFile.name.split('.').pop()?.toLowerCase() || '';
        const storagePath = `${project.id}/monitoring/${Date.now()}-${sanitizeFileName(selectedFile.name)}`;
        const { error: uploadError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(storagePath, selectedFile, {
            contentType: selectedFile.type || undefined,
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
        filePayload = {
          storage_bucket: STORAGE_BUCKET,
          storage_path: storagePath,
          public_url: publicUrlData.publicUrl,
          file_name: selectedFile.name,
          file_extension: extension,
          mime_type: selectedFile.type || null,
          file_size: selectedFile.size
        };
      }

      const { data, error } = await supabase.functions.invoke('monthly-monitoring', {
        body: {
          action: 'create_job',
          schema: supabaseSchema,
          job: {
            project_id: project.id,
            website_url: parsedUrl.toString(),
            review_frequency: reviewFrequency,
            pages_to_monitor: pagesToMonitor.trim(),
            report_delivery_preference: reportDeliveryPreference,
            next_run_at: getNextRunAt(reviewFrequency),
            metadata: {
              source: 'monthly_monitoring_page',
              project_name: project.name,
              industry: project.niche,
              target_country: project.location,
              strictness: project.tone,
              review_notes: project.reviewNotes || ''
            },
            ...filePayload
          }
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setSuccessMsg('Monitoring setup saved. Reports will be generated on the selected schedule.');
      setSelectedFile(null);
      await fetchMonitoringRecords();
    } catch (error: any) {
      setErrorMsg(error?.message || 'Failed to save monitoring setup.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto animate-in fade-in duration-500 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-800">Monthly Monitoring</h2>
            <SectionInfo
              label="Monthly Monitoring"
              description="Set up recurring compliance checks for a website or supporting documents over time."
            />
          </div>
          <p className="text-sm text-slate-500">
            {project ? `${project.name} automated website and document monitoring.` : 'Select a project to set up monitoring.'}
          </p>
        </div>
      </div>

      {!project && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-700">
          Please select a project before setting up monthly monitoring.
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section className="xl:col-span-2 rounded-2xl border border-slate-100 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-black text-slate-900">Monitoring Setup</h3>
              <SectionInfo
                label="Monitoring Setup"
                description="Choose what should be checked, how often it should run, and how reports should be delivered."
              />
            </div>
          </div>

          <div className="p-4 space-y-4">
            <div className="space-y-1.5">
              <label className={labelClass}>
                Website URL
                <SectionInfo
                  size="compact"
                  label="Website URL"
                  description="Enter the website or landing page that should be checked repeatedly for compliance issues."
                />
              </label>
              <div className="relative">
                <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="url"
                  required
                  disabled={!project || isSaving}
                  value={websiteUrl}
                  onChange={event => setWebsiteUrl(event.target.value)}
                  placeholder="https://example.com/product-page"
                  className={`${inputClass} pl-10`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={labelClass}>
                Optional PDF/DOCX Upload
                <SectionInfo
                  size="compact"
                  label="Optional PDF/DOCX Upload"
                  description="Upload supporting documents such as brochures, claims sheets, disclosure PDFs, or policy documents for monitoring context."
                />
              </label>
              <label className={`flex min-h-[96px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center transition-all ${!project || isSaving ? 'cursor-not-allowed opacity-60' : 'hover:border-indigo-200 hover:bg-indigo-50/30'}`}>
                <Upload className="w-6 h-6 text-slate-300 mb-2" />
                <span className="text-xs font-bold text-slate-700">{selectedFile ? selectedFile.name : 'Select a PDF or DOCX file'}</span>
                <span className="mt-1 text-[11px] text-slate-500">Documents are stored with the monitoring setup.</span>
                <input type="file" accept={FILE_ACCEPT} className="sr-only" disabled={!project || isSaving} onChange={handleFileChange} />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className={labelClass}>
                  Review Frequency
                  <SectionInfo
                    size="compact"
                    label="Review Frequency"
                    description="Choose whether monitoring should run weekly or monthly."
                  />
                </label>
                <select
                  value={reviewFrequency}
                  disabled={!project || isSaving}
                  onChange={event => setReviewFrequency(event.target.value as ReviewFrequency)}
                  className={`${inputClass} appearance-none`}
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className={labelClass}>
                  Report Delivery Preference
                  <SectionInfo
                    size="compact"
                    label="Report Delivery Preference"
                    description="Choose where the monitoring summary should be prepared for review."
                  />
                </label>
                <select
                  value={reportDeliveryPreference}
                  disabled={!project || isSaving}
                  onChange={event => setReportDeliveryPreference(event.target.value)}
                  className={`${inputClass} appearance-none`}
                >
                  <option>Dashboard report</option>
                  <option>Email summary</option>
                  <option>Dashboard and email</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={labelClass}>
                Pages to Monitor / Notes
                <SectionInfo
                  size="compact"
                  label="Pages to Monitor / Notes"
                  description="List specific pages, claims, products, disclosure areas, or review instructions for the recurring checks."
                />
              </label>
              <textarea
                disabled={!project || isSaving}
                value={pagesToMonitor}
                onChange={event => setPagesToMonitor(event.target.value)}
                placeholder="Example: Monitor homepage, pricing page, testimonial section, and any new discount claims."
                className={`${inputClass} min-h-[110px] resize-y leading-relaxed`}
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-100 transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                Start Monitoring
              </button>
            </div>
          </div>
        </section>

        <aside className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm space-y-3">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-black text-slate-900">Monthly Report Output</h3>
              <SectionInfo
                label="Monthly Report Output"
                description="Generated reports summarize recurring compliance performance and recommended next actions."
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Each monitoring run can produce a monthly compliance summary.</p>
          </div>

          {[
            ['Monthly compliance score', 'A score from 0 to 100 for the monitored period.'],
            ['Common issues found', 'Repeated or frequent issues seen during checks.'],
            ['Risk trend', 'Whether risk appears stable, improving, or worsening.'],
            ['Repeated claims/disclosure problems', 'Claims or disclosure gaps that keep appearing.'],
            ['Recommended actions for next month', 'Practical fixes and review priorities.']
          ].map(([title, description]) => (
            <div key={title} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">{title}</div>
              <div className="mt-1 text-[11px] font-semibold text-slate-600 leading-relaxed">{description}</div>
            </div>
          ))}

          <div className="rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-700 flex gap-2">
            <Mail className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Delivery preferences are saved now; email delivery can be wired into the scheduled function later.</span>
          </div>
        </aside>
      </form>

      {project && (
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-black text-slate-900">Saved Monitoring Setups</h3>
                <SectionInfo
                  label="Saved Monitoring Setups"
                  description="These are the monitoring jobs saved for this project. Scheduled runs use these settings."
                />
              </div>
              {isLoadingRecords && <Loader2 className="h-4 w-4 animate-spin text-slate-300" />}
            </div>

            <div className="space-y-2">
              {monitoringJobs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-xs font-semibold text-slate-400">
                  No monitoring setup has been saved for this project yet.
                </div>
              ) : monitoringJobs.map(job => (
                <div key={job.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-black text-slate-800">{job.website_url}</div>
                      <div className="mt-1 text-[11px] font-semibold text-slate-500">
                        {job.review_frequency} - {job.report_delivery_preference}
                      </div>
                    </div>
                    <span className="rounded-full bg-white px-2 py-1 text-[10px] font-black uppercase tracking-widest text-slate-500">
                      {job.status}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] font-semibold text-slate-500 sm:grid-cols-2">
                    <span>Last run: {job.last_run_at ? new Date(job.last_run_at).toLocaleDateString() : 'Not run yet'}</span>
                    <span>Next run: {job.next_run_at ? new Date(job.next_run_at).toLocaleDateString() : 'Not scheduled'}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-black text-slate-900">Generated Monthly Reports</h3>
                <SectionInfo
                  label="Generated Monthly Reports"
                  description="Completed monitoring runs save monthly report summaries here for this project."
                />
              </div>
              {isLoadingRecords && <Loader2 className="h-4 w-4 animate-spin text-slate-300" />}
            </div>

            <div className="space-y-2">
              {monthlyReports.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-xs font-semibold text-slate-400">
                  No monthly reports have been generated yet.
                </div>
              ) : monthlyReports.map(report => (
                <div key={report.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-black text-slate-800">
                        {new Date(report.report_month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-slate-500">Risk trend: {report.risk_trend}</div>
                    </div>
                    <div className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-indigo-600">
                      {report.monthly_compliance_score}/100
                    </div>
                  </div>
                  {report.summary && <p className="mt-2 text-[11px] font-semibold leading-relaxed text-slate-600">{report.summary}</p>}
                  {(report.common_issues_found || []).length > 0 && (
                    <div className="mt-2 text-[11px] font-semibold text-slate-500">
                      Common issues: {(report.common_issues_found || []).slice(0, 2).join('; ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

export default MonthlyMonitoring;
