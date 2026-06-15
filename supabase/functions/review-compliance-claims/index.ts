import "jsr:@supabase/functions-js/edge-runtime.d.ts";

type InputType = "text" | "document" | "image" | "url";
type RiskLevel = "Safe" | "Medium" | "High";

interface ReviewRequest {
  project?: {
    id?: string;
    name?: string;
    industry?: string;
    targetCountry?: string;
    complianceStrictness?: string;
    websiteUrl?: string;
    reviewNotes?: string;
  };
  input?: {
    type?: InputType;
    text?: string;
    url?: string;
    fileUrl?: string;
    fileName?: string;
    mimeType?: string;
  };
}

interface ComplianceReport {
  compliance_score: number;
  risk_level: RiskLevel;
  detected_issues: string[];
  risky_claims: string[];
  missing_disclosures: string[];
  prohibited_wording: string[];
  safe_areas: string[];
  recommended_safer_text: string[];
  corrected_improved_version: string;
  final_summary: string;
  consultant_summary?: ConsultantSummary;
}

interface ConsultantSummary {
  overall_result: {
    compliance_score: number;
    risk_level: RiskLevel;
    conclusion: string;
  };
  what_is_good: string[];
  issues_found: ConsultantIssue[];
  recommended_actions: string[];
  expected_compliance_after_fixes: {
    estimated_score: number;
    estimated_risk_level: RiskLevel;
    explanation: string;
  };
}

interface ConsultantIssue {
  problematic_text: string;
  why_it_is_risky: string;
  applicable_regulation_or_reasoning: string;
  practical_fix: string;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_TEXT_CHARS = 45000;
const MAX_FILE_BYTES = 18 * 1024 * 1024;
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

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
};

const fetchWithTimeout = async (url: string, timeoutMs = 15000) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "ComplianceClaimsReviewAgent/1.0",
      },
    });
  } finally {
    clearTimeout(timeout);
  }
};

const fetchPageText = async (url: string) => {
  const response = await fetchWithTimeout(url);
  if (!response.ok) {
    throw new Error(`Unable to fetch webpage content (${response.status}).`);
  }

  const contentType = response.headers.get("content-type") || "";
  const raw = await response.text();
  if (contentType.includes("html")) return stripHtml(raw);
  return cleanText(raw);
};

const fetchFileDataUri = async (fileUrl: string, mimeType?: string) => {
  const response = await fetchWithTimeout(fileUrl, 20000);
  if (!response.ok) {
    throw new Error(`Unable to read uploaded file (${response.status}).`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_FILE_BYTES) {
    throw new Error("Uploaded file is too large for direct AI review. Please upload a smaller file.");
  }

  const resolvedMimeType = mimeType || response.headers.get("content-type") || "application/octet-stream";
  return `data:${resolvedMimeType};base64,${bytesToBase64(bytes)}`;
};

const assertRequest = (payload: ReviewRequest) => {
  const project = payload.project;
  const input = payload.input;

  if (!project?.id) throw new Error("Missing project id.");
  if (!project.industry?.trim()) throw new Error("Missing project industry.");
  if (!project.targetCountry?.trim()) throw new Error("Missing target country.");
  if (!project.complianceStrictness?.trim()) throw new Error("Missing compliance strictness.");
  if (!input?.type) throw new Error("Missing review input type.");

  if (input.type === "text" && !input.text?.trim()) {
    throw new Error("Pasted text is required for text reviews.");
  }
  if (input.type === "url" && !input.url?.trim() && !input.text?.trim()) {
    throw new Error("A webpage URL or extracted webpage text is required.");
  }
  if ((input.type === "document" || input.type === "image") && !input.text?.trim() && !input.fileUrl?.trim()) {
    throw new Error("Uploaded file text or file URL is required.");
  }
};

const buildJsonSchema = () => ({
  type: "object",
  additionalProperties: false,
  required: [
    "compliance_score",
    "risk_level",
    "detected_issues",
    "risky_claims",
    "missing_disclosures",
    "prohibited_wording",
    "safe_areas",
    "recommended_safer_text",
    "corrected_improved_version",
    "final_summary",
    "consultant_summary",
  ],
  properties: {
    compliance_score: { type: "integer", minimum: 0, maximum: 100 },
    risk_level: { type: "string", enum: ["Safe", "Medium", "High"] },
    detected_issues: { type: "array", items: { type: "string" } },
    risky_claims: { type: "array", items: { type: "string" } },
    missing_disclosures: { type: "array", items: { type: "string" } },
    prohibited_wording: { type: "array", items: { type: "string" } },
    safe_areas: { type: "array", items: { type: "string" } },
    recommended_safer_text: { type: "array", items: { type: "string" } },
    corrected_improved_version: { type: "string" },
    final_summary: { type: "string" },
    consultant_summary: {
      type: "object",
      additionalProperties: false,
      required: [
        "overall_result",
        "what_is_good",
        "issues_found",
        "recommended_actions",
        "expected_compliance_after_fixes",
      ],
      properties: {
        overall_result: {
          type: "object",
          additionalProperties: false,
          required: ["compliance_score", "risk_level", "conclusion"],
          properties: {
            compliance_score: { type: "integer", minimum: 0, maximum: 100 },
            risk_level: { type: "string", enum: ["Safe", "Medium", "High"] },
            conclusion: { type: "string" },
          },
        },
        what_is_good: { type: "array", items: { type: "string" } },
        issues_found: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "problematic_text",
              "why_it_is_risky",
              "applicable_regulation_or_reasoning",
              "practical_fix",
            ],
            properties: {
              problematic_text: { type: "string" },
              why_it_is_risky: { type: "string" },
              applicable_regulation_or_reasoning: { type: "string" },
              practical_fix: { type: "string" },
            },
          },
        },
        recommended_actions: { type: "array", items: { type: "string" } },
        expected_compliance_after_fixes: {
          type: "object",
          additionalProperties: false,
          required: ["estimated_score", "estimated_risk_level", "explanation"],
          properties: {
            estimated_score: { type: "integer", minimum: 0, maximum: 100 },
            estimated_risk_level: { type: "string", enum: ["Safe", "Medium", "High"] },
            explanation: { type: "string" },
          },
        },
      },
    },
  },
});

const buildPrompt = (payload: ReviewRequest, extractedText: string) => {
  const project = payload.project!;
  const input = payload.input!;

  return [
    "You are a senior compliance and marketing-claims reviewer.",
    "Review the submitted content using the project context below.",
    "",
    `Industry: ${project.industry}`,
    `Target country / jurisdiction: ${project.targetCountry}`,
    `Compliance strictness: ${project.complianceStrictness}`,
    `Project website URL: ${project.websiteUrl || "Not provided"}`,
    `Optional review notes: ${project.reviewNotes || "None"}`,
    `Input type: ${input.type}`,
    "",
    "Rules:",
    "- Do not invent issues, fake problems, or mark correct/safe sentences as risky just to populate the report.",
    "- If the content is safe, use risk_level \"Safe\", give a high compliance_score, keep issue arrays empty, and clearly say it is safe.",
    "- Evaluate claims according to the selected industry and target country. For example, UAE healthcare and US healthcare may require different analysis.",
    "- Identify unsupported objective claims, absolute guarantees, missing/unclear disclosures, risky testimonials, prohibited wording, and safer alternatives only when supported by the submitted content.",
    "- This is compliance review support, not legal advice.",
    "- Write consultant_summary in simple business language that a customer can act on before publishing.",
    "- In consultant_summary.overall_result, include the compliance score, risk level, and a one-line conclusion.",
    "- In consultant_summary.what_is_good, list the compliant or safe parts of the content.",
    "- In consultant_summary.issues_found, every issue must include the exact problematic text, why it is risky, the applicable regulation or reasoning based on the selected industry and target country, and a practical fix.",
    "- In consultant_summary.recommended_actions, give clear steps the customer should take.",
    "- In consultant_summary.expected_compliance_after_fixes, estimate the score and risk level after the recommendations are applied.",
    "- Keep final_summary as a brief backward-compatible paragraph, but put the detailed customer-facing explanation in consultant_summary.",
    "- Avoid technical AI wording. Make the report feel prepared by a professional compliance consultant.",
    "- Return only the JSON object required by the schema.",
    "",
    "Extracted text or review context:",
    extractedText || "The submitted file is attached to this request. Review the attached file content directly.",
  ].join("\n");
};

const parseOpenAIReport = (responseBody: any): ComplianceReport => {
  const outputText =
    responseBody.output_text ||
    responseBody.output?.flatMap((item: any) => item.content || [])
      ?.map((content: any) => content.text || "")
      ?.join("") ||
    "";

  if (!outputText.trim()) {
    throw new Error("OpenAI returned an empty compliance report.");
  }

  const report = JSON.parse(outputText) as ComplianceReport;
  const consultantSummary = parseConsultantSummary(report.consultant_summary);
  return {
    compliance_score: Math.max(0, Math.min(100, Number(report.compliance_score) || 0)),
    risk_level: ["Safe", "Medium", "High"].includes(report.risk_level) ? report.risk_level : "Medium",
    detected_issues: Array.isArray(report.detected_issues) ? report.detected_issues : [],
    risky_claims: Array.isArray(report.risky_claims) ? report.risky_claims : [],
    missing_disclosures: Array.isArray(report.missing_disclosures) ? report.missing_disclosures : [],
    prohibited_wording: Array.isArray(report.prohibited_wording) ? report.prohibited_wording : [],
    safe_areas: Array.isArray(report.safe_areas) ? report.safe_areas : [],
    recommended_safer_text: Array.isArray(report.recommended_safer_text) ? report.recommended_safer_text : [],
    corrected_improved_version: String(report.corrected_improved_version || ""),
    final_summary: String(report.final_summary || ""),
    ...(consultantSummary ? { consultant_summary: consultantSummary } : {}),
  };
};

const normalizeRiskLevel = (value: unknown): RiskLevel =>
  ["Safe", "Medium", "High"].includes(String(value)) ? String(value) as RiskLevel : "Medium";

const normalizeScore = (value: unknown) =>
  Math.max(0, Math.min(100, Number(value) || 0));

const parseConsultantSummary = (summary: any): ConsultantSummary | null => {
  if (!summary || typeof summary !== "object") return null;

  const issues = Array.isArray(summary.issues_found)
    ? summary.issues_found.map((issue: any) => ({
      problematic_text: String(issue?.problematic_text || ""),
      why_it_is_risky: String(issue?.why_it_is_risky || ""),
      applicable_regulation_or_reasoning: String(issue?.applicable_regulation_or_reasoning || ""),
      practical_fix: String(issue?.practical_fix || ""),
    }))
    : [];

  return {
    overall_result: {
      compliance_score: normalizeScore(summary.overall_result?.compliance_score),
      risk_level: normalizeRiskLevel(summary.overall_result?.risk_level),
      conclusion: String(summary.overall_result?.conclusion || ""),
    },
    what_is_good: Array.isArray(summary.what_is_good) ? summary.what_is_good.map(String) : [],
    issues_found: issues,
    recommended_actions: Array.isArray(summary.recommended_actions) ? summary.recommended_actions.map(String) : [],
    expected_compliance_after_fixes: {
      estimated_score: normalizeScore(summary.expected_compliance_after_fixes?.estimated_score),
      estimated_risk_level: normalizeRiskLevel(summary.expected_compliance_after_fixes?.estimated_risk_level),
      explanation: String(summary.expected_compliance_after_fixes?.explanation || ""),
    },
  };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) {
      return jsonResponse({ error: "OPENAI_API_KEY is not configured in Supabase secrets." }, 500);
    }
    const openAIModel = Deno.env.get("OPENAI_MODEL")?.trim() || DEFAULT_OPENAI_MODEL;

    const payload = await req.json() as ReviewRequest;
    assertRequest(payload);

    const input = payload.input!;
    let extractedText = cleanText(input.text || "");
    const content: Record<string, unknown>[] = [];

    if (input.type === "url" && !extractedText && input.url) {
      extractedText = await fetchPageText(input.url);
    }

    const prompt = buildPrompt(payload, extractedText);
    content.push({ type: "input_text", text: prompt });

    if (!extractedText && input.fileUrl && input.type === "image") {
      content.push({ type: "input_image", image_url: input.fileUrl });
    }

    if (!extractedText && input.fileUrl && input.type === "document") {
      const fileData = await fetchFileDataUri(input.fileUrl, input.mimeType);
      content.push({
        type: "input_file",
        filename: input.fileName || "review-document",
        file_data: fileData,
      });
    }

    const openAIResponse = await fetch(OPENAI_RESPONSES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: openAIModel,
        input: [{ role: "user", content }],
        text: {
          format: {
            type: "json_schema",
            name: "compliance_claims_review_report",
            strict: true,
            schema: buildJsonSchema(),
          },
        },
        max_output_tokens: 3500,
      }),
    });

    const responseBody = await openAIResponse.json().catch(() => null);
    if (!openAIResponse.ok) {
      const message = responseBody?.error?.message || `OpenAI request failed (${openAIResponse.status}).`;
      return jsonResponse({ error: message }, openAIResponse.status >= 500 ? 502 : 400);
    }

    return jsonResponse({
      report: parseOpenAIReport(responseBody),
      model: responseBody?.model || openAIModel,
    });
  } catch (error) {
    console.error("review-compliance-claims failed", error);
    return jsonResponse({
      error: error instanceof Error ? error.message : "Compliance review failed.",
    }, 400);
  }
});
