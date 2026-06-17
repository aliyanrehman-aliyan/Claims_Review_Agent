import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.48.1";

type ReviewFrequency = "weekly" | "monthly";
type RiskTrend = "Improving" | "Stable" | "Worsening" | "Not enough history";

interface MonitoringJob {
  id: string;
  project_id: string;
  website_url: string;
  review_frequency: ReviewFrequency;
  pages_to_monitor: string;
  report_delivery_preference: string;
  public_url: string | null;
  file_name: string | null;
  mime_type: string | null;
  metadata: Record<string, unknown>;
}

interface MonitoringProject {
  id: string;
  name: string;
  website_url: string | null;
  industry: string | null;
  target_country: string | null;
  compliance_strictness: string | null;
  review_preferences: Record<string, unknown> | null;
}

interface MonthlyMonitoringReport {
  monthly_compliance_score: number;
  risk_trend: RiskTrend;
  common_issues_found: string[];
  repeated_claims_disclosure_problems: string[];
  recommended_actions_next_month: string[];
  summary: string;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_SCHEMAS = ["ag_claims_review", "ag_claims_review_dev", "ag_claims_review_test"];
const MAX_TEXT_CHARS = 50000;
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

const cleanText = (value: string) =>
  value.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_CHARS);

const stripHtml = (html: string) =>
  cleanText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">"),
  );

const fetchWithTimeout = async (url: string, timeoutMs = 20000) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "ComplianceClaimsMonthlyMonitoring/1.0",
      },
    });
  } finally {
    clearTimeout(timeout);
  }
};

const fetchTextFromUrl = async (url: string) => {
  const response = await fetchWithTimeout(url);
  if (!response.ok) {
    throw new Error(`Unable to fetch monitored content (${response.status}).`);
  }

  const contentType = response.headers.get("content-type") || "";
  const raw = await response.text();
  return contentType.includes("html") ? stripHtml(raw) : cleanText(raw);
};

const getReportMonth = () => {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
};

const getNextRunAt = (frequency: ReviewFrequency) => {
  const next = new Date();
  next.setUTCDate(next.getUTCDate() + (frequency === "weekly" ? 7 : 30));
  return next.toISOString();
};

const buildJsonSchema = () => ({
  type: "object",
  additionalProperties: false,
  required: [
    "monthly_compliance_score",
    "risk_trend",
    "common_issues_found",
    "repeated_claims_disclosure_problems",
    "recommended_actions_next_month",
    "summary",
  ],
  properties: {
    monthly_compliance_score: { type: "integer", minimum: 0, maximum: 100 },
    risk_trend: { type: "string", enum: ["Improving", "Stable", "Worsening", "Not enough history"] },
    common_issues_found: { type: "array", items: { type: "string" } },
    repeated_claims_disclosure_problems: { type: "array", items: { type: "string" } },
    recommended_actions_next_month: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
});

const parseOpenAIReport = (responseBody: any): MonthlyMonitoringReport => {
  const outputText = responseBody?.output_text;
  if (typeof outputText === "string" && outputText.trim()) {
    return JSON.parse(outputText);
  }

  const content = responseBody?.output?.[0]?.content?.find((item: any) => item.type === "output_text")?.text;
  if (typeof content === "string" && content.trim()) {
    return JSON.parse(content);
  }

  throw new Error("OpenAI returned an empty monthly monitoring report.");
};

const buildPrompt = (job: MonitoringJob, project: MonitoringProject, websiteText: string, documentText: string) => {
  const reviewNotes = project.review_preferences?.reviewNotes || project.review_preferences?.review_notes || "";

  return [
    "You are a senior compliance reviewer preparing a recurring monthly monitoring report.",
    "Review the monitored website/pages and any uploaded document context. Focus on customer claims, disclosures, testimonials, risk language, repeated issues, and practical next actions.",
    "",
    "Project context:",
    `- Project: ${project.name}`,
    `- Industry: ${project.industry || "Not provided"}`,
    `- Target country: ${project.target_country || "Not provided"}`,
    `- Compliance strictness: ${project.compliance_strictness || "Balanced"}`,
    `- Review notes: ${reviewNotes || "None"}`,
    "",
    "Monitoring setup:",
    `- Website URL: ${job.website_url}`,
    `- Frequency: ${job.review_frequency}`,
    `- Pages to monitor / notes: ${job.pages_to_monitor || "Not specified"}`,
    `- Report delivery preference: ${job.report_delivery_preference}`,
    `- Uploaded document: ${job.file_name || "None"}`,
    "",
    "Website/page content:",
    websiteText || "No website text available.",
    "",
    "Uploaded document text/context:",
    documentText || "No uploaded document text available.",
    "",
    "Return a concise JSON report only. Do not include markdown.",
  ].join("\n");
};

const runOpenAIReview = async (job: MonitoringJob, project: MonitoringProject, websiteText: string, documentText: string) => {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured in Supabase secrets.");
  }

  const response = await fetch(OPENAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: Deno.env.get("OPENAI_MODEL") || DEFAULT_OPENAI_MODEL,
      input: buildPrompt(job, project, websiteText, documentText),
      text: {
        format: {
          type: "json_schema",
          name: "monthly_monitoring_report",
          strict: true,
          schema: buildJsonSchema(),
        },
      },
    }),
  });

  const responseBody = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = responseBody?.error?.message || `OpenAI request failed (${response.status}).`;
    throw new Error(message);
  }

  return parseOpenAIReport(responseBody);
};

const processJob = async (supabase: any, job: MonitoringJob) => {
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, name, website_url, industry, target_country, compliance_strictness, review_preferences")
    .eq("id", job.project_id)
    .single();

  if (projectError || !project) {
    throw new Error(projectError?.message || "Project not found for monitoring job.");
  }

  const websiteText = await fetchTextFromUrl(job.website_url);
  const documentText = job.public_url ? await fetchTextFromUrl(job.public_url).catch(() => "") : "";
  const report = await runOpenAIReview(job, project as MonitoringProject, websiteText, documentText);
  const reportMonth = getReportMonth();

  const { data: savedReport, error: reportError } = await supabase
    .from("monthly_reports")
    .upsert({
      monitoring_job_id: job.id,
      project_id: job.project_id,
      report_month: reportMonth,
      monthly_compliance_score: report.monthly_compliance_score,
      risk_trend: report.risk_trend,
      common_issues_found: report.common_issues_found,
      repeated_claims_disclosure_problems: report.repeated_claims_disclosure_problems,
      recommended_actions_next_month: report.recommended_actions_next_month,
      summary: report.summary,
      ai_response: report,
      report_status: "completed",
    }, { onConflict: "monitoring_job_id,report_month" })
    .select()
    .single();

  if (reportError) throw reportError;

  const { error: updateError } = await supabase
    .from("monitoring_jobs")
    .update({
      last_run_at: new Date().toISOString(),
      next_run_at: getNextRunAt(job.review_frequency),
      status: "active",
    })
    .eq("id", job.id);

  if (updateError) throw updateError;

  return savedReport;
};

const createMonitoringJob = async (supabase: any, payload: Record<string, unknown>) => {
  const projectId = String(payload.project_id || "");
  const websiteUrl = String(payload.website_url || "").trim();
  const reviewFrequency = payload.review_frequency === "weekly" ? "weekly" : "monthly";

  if (!projectId) throw new Error("project_id is required.");
  if (!websiteUrl) throw new Error("website_url is required.");

  try {
    new URL(websiteUrl);
  } catch {
    throw new Error("website_url must be a valid URL.");
  }

  const { data, error } = await supabase
    .from("monitoring_jobs")
    .insert({
      project_id: projectId,
      website_url: websiteUrl,
      review_frequency: reviewFrequency,
      pages_to_monitor: String(payload.pages_to_monitor || "").trim(),
      report_delivery_preference: String(payload.report_delivery_preference || "Dashboard report"),
      next_run_at: String(payload.next_run_at || getNextRunAt(reviewFrequency)),
      storage_bucket: payload.storage_bucket || null,
      storage_path: payload.storage_path || null,
      public_url: payload.public_url || null,
      file_name: payload.file_name || null,
      file_extension: payload.file_extension || null,
      mime_type: payload.mime_type || null,
      file_size: payload.file_size || null,
      metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {},
    })
    .select()
    .single();

  if (error) throw error;
  return data;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return jsonResponse({ ok: true });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Supabase function environment is missing database credentials." }, 500);
    }

    const body = await req.json().catch(() => ({}));
    const requestedSchema = String(body.schema || Deno.env.get("SUPABASE_SCHEMA") || "ag_claims_review");
    const schema = ALLOWED_SCHEMAS.includes(requestedSchema) ? requestedSchema : "ag_claims_review";
    const action = String(body.action || "run_due");
    const jobId = String(body.jobId || "");

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      db: { schema },
    });

    let jobs: MonitoringJob[] = [];

    if (action === "create_job") {
      const jobPayload = body.job && typeof body.job === "object" ? body.job as Record<string, unknown> : {};
      const job = await createMonitoringJob(supabase, jobPayload);
      return jsonResponse({ job });
    }

    if (action === "run_job") {
      if (!jobId) return jsonResponse({ error: "jobId is required for run_job." }, 400);
      const { data, error } = await supabase.from("monitoring_jobs").select("*").eq("id", jobId).single();
      if (error || !data) return jsonResponse({ error: error?.message || "Monitoring job not found." }, 404);
      jobs = [data as MonitoringJob];
    } else if (action === "run_due") {
      const { data, error } = await supabase
        .from("monitoring_jobs")
        .select("*")
        .eq("status", "active")
        .or(`next_run_at.is.null,next_run_at.lte.${new Date().toISOString()}`)
        .limit(10);

      if (error) throw error;
      jobs = (data || []) as MonitoringJob[];
    } else {
      return jsonResponse({ error: "Invalid action." }, 400);
    }

    const reports = [];
    const errors = [];

    for (const job of jobs) {
      try {
        reports.push(await processJob(supabase, job));
      } catch (error) {
        errors.push({ jobId: job.id, error: error instanceof Error ? error.message : "Unknown monitoring error." });
        await supabase.from("monitoring_jobs").update({ status: "failed" }).eq("id", job.id);
      }
    }

    return jsonResponse({ processed: reports.length, reports, errors });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected monthly monitoring error.",
    }, 500);
  }
});
