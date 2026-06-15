import React, { useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Project } from '../types';
import SectionInfo from '../components/SectionInfo';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileImage,
  FileText,
  Globe,
  Link2,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload
} from 'lucide-react';

interface ComplianceReviewCenterProps {
  project: Project | null;
}

type ReviewInput = 'text' | 'document' | 'image' | 'url';
type RiskLevel = 'Safe' | 'Medium' | 'High';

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

const STORAGE_BUCKET = 'claims-review-assets';
const SUPPORTED_DOCUMENT_EXTENSIONS = ['pdf', 'docx', 'txt'];
const SUPPORTED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];
const FILE_ACCEPT = {
  document: '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain',
  image: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'
};

const inputOptions: Array<{ id: ReviewInput; label: string; description: string; icon: typeof FileText }> = [
  { id: 'text', label: 'Paste Text', description: 'Review ad copy, emails, and claim drafts.', icon: FileText },
  { id: 'document', label: 'Upload Document', description: 'Upload PDF, DOCX, or TXT files.', icon: Upload },
  { id: 'image', label: 'Upload Image', description: 'Upload PNG, JPG, JPEG, or WEBP files.', icon: FileImage },
  { id: 'url', label: 'Enter Webpage URL', description: 'Review a webpage URL.', icon: Globe }
];

const reportSectionDescriptions: Record<string, string> = {
  'Detected Issues': 'Review the main compliance concerns found in the content.',
  'Risky Claims': 'Check claims that may need evidence, softer wording, or legal review.',
  'Missing Disclosures': 'Add these disclaimers or clarifications before publishing.',
  'Prohibited Wording': 'Remove or rewrite wording that may be too risky or restricted.',
  'Safe Areas': 'Use this to see what already looks acceptable in the reviewed content.',
  'Recommended Safer Text': 'Use these suggestions as safer alternatives to risky wording.',
  'What is Good': 'Shows parts of the content that appear compliant or low risk.',
  'Recommended Actions': 'Follow these practical next steps to improve the content.'
};

const ComplianceReviewCenter: React.FC<ComplianceReviewCenterProps> = ({ project }) => {
  const [activeInput, setActiveInput] = useState<ReviewInput>('text');
  const [reviewText, setReviewText] = useState('');
  const [reviewUrl, setReviewUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [report, setReport] = useState<ComplianceReport | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedAsset, setSavedAsset] = useState<{ id: string; label: string; publicUrl?: string } | null>(null);

  const activeOption = useMemo(() => inputOptions.find(option => option.id === activeInput)!, [activeInput]);
  const projectId = project?.id || null;
  const projectName = project?.name || '';
  const canSubmit = Boolean(projectId) && !isSubmitting && (
    activeInput === 'text'
      ? reviewText.trim().length > 0
      : activeInput === 'url'
        ? reviewUrl.trim().length > 0
        : Boolean(selectedFile)
  );

  const handleInputChange = (nextInput: ReviewInput) => {
    setActiveInput(nextInput);
    setReport(null);
    setErrorMsg(null);
    setSavedAsset(null);
    setSelectedFile(null);
  };

  const getFileExtension = (fileName: string) => fileName.split('.').pop()?.toLowerCase() || '';

  const validateFile = (file: File, type: ReviewInput) => {
    const extension = getFileExtension(file.name);
    const allowed = type === 'document' ? SUPPORTED_DOCUMENT_EXTENSIONS : SUPPORTED_IMAGE_EXTENSIONS;
    if (!allowed.includes(extension)) {
      return `${type === 'document' ? 'Document' : 'Image'} must be one of: ${allowed.join(', ').toUpperCase()}.`;
    }
    return null;
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    setErrorMsg(null);
    setSavedAsset(null);
    setReport(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const validationError = validateFile(file, activeInput);
    if (validationError) {
      setSelectedFile(null);
      setErrorMsg(validationError);
      event.target.value = '';
      return;
    }

    setSelectedFile(file);
  };

  const sanitizeFileName = (fileName: string) =>
    fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-');

  const buildAsset = async () => {
    if (!projectId) throw new Error('Please select a project before running a review.');

    let assetPayload: Record<string, any>;
    let assetLabel = 'Review asset';
    let publicUrl = '';
    let extractedText = '';

    if (activeInput === 'text') {
      assetLabel = 'Pasted text review';
      extractedText = reviewText.trim();
      assetPayload = {
        project_id: projectId,
        asset_type: 'text',
        input_method: 'paste_text',
        title: assetLabel,
        original_text: extractedText,
        metadata: { source: 'customer_workspace' }
      };
    } else if (activeInput === 'url') {
      assetLabel = 'Webpage URL review';
      assetPayload = {
        project_id: projectId,
        asset_type: 'url',
        input_method: 'webpage_url',
        title: assetLabel,
        source_url: reviewUrl.trim(),
        metadata: { source: 'customer_workspace' }
      };
    } else {
      if (!selectedFile) throw new Error('Please select a supported file before running a review.');

      const extension = getFileExtension(selectedFile.name);
      const storagePath = `${projectId}/${Date.now()}-${sanitizeFileName(selectedFile.name)}`;
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, selectedFile, {
          contentType: selectedFile.type || undefined,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
      publicUrl = publicUrlData.publicUrl;
      assetLabel = selectedFile.name;

      if (extension === 'txt') {
        extractedText = await selectedFile.text();
      }

      assetPayload = {
        project_id: projectId,
        asset_type: activeInput,
        input_method: activeInput === 'document' ? 'upload_document' : 'upload_image',
        title: selectedFile.name,
        storage_bucket: STORAGE_BUCKET,
        storage_path: storagePath,
        public_url: publicUrl,
        file_name: selectedFile.name,
        file_extension: extension,
        mime_type: selectedFile.type || null,
        file_size: selectedFile.size,
        metadata: {
          source: 'customer_workspace',
          extraction_status: extractedText ? 'text_extracted' : 'sent_to_edge_function'
        }
      };
    }

    const { data: asset, error: assetError } = await supabase
      .from('review_assets')
      .insert(assetPayload)
      .select()
      .single();

    if (assetError) throw assetError;

    return {
      assetId: asset.id as string,
      assetLabel,
      publicUrl,
      extractedText
    };
  };

  const runEdgeReview = async (assetContext: { publicUrl?: string; extractedText?: string }) => {
    if (!project) throw new Error('Please select a project before running a review.');

    const file = selectedFile;
    const { data, error } = await supabase.functions.invoke('review-compliance-claims', {
      body: {
        project: {
          id: project.id,
          name: project.name,
          industry: project.niche,
          targetCountry: project.location,
          complianceStrictness: project.tone,
          websiteUrl: project.websiteUrl,
          reviewNotes: project.reviewNotes || ''
        },
        input: {
          type: activeInput,
          text: activeInput === 'text' ? reviewText.trim() : assetContext.extractedText || '',
          url: activeInput === 'url' ? reviewUrl.trim() : '',
          fileUrl: assetContext.publicUrl || '',
          fileName: file?.name || '',
          mimeType: file?.type || ''
        }
      }
    });

    if (error) {
      let message = error.message || 'Compliance review function failed.';
      const context = (error as any).context;
      if (context && typeof context.json === 'function') {
        try {
          const body = await context.json();
          message = body?.error || message;
        } catch {
          // Keep the Supabase client error message if the response body is unavailable.
        }
      }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    if (!data?.report) throw new Error('Compliance review did not return a report.');

    return data.report as ComplianceReport;
  };

  const saveReport = async (assetId: string, nextReport: ComplianceReport) => {
    if (!projectId) throw new Error('Please select a project before saving a report.');

    const { error } = await supabase.from('review_reports').insert({
      project_id: projectId,
      asset_id: assetId,
      compliance_score: nextReport.compliance_score,
      risk_level: nextReport.risk_level,
      detected_issues: nextReport.detected_issues,
      missing_disclosures: nextReport.missing_disclosures,
      risky_claims: nextReport.risky_claims,
      prohibited_words: nextReport.prohibited_wording,
      recommendations: nextReport.recommended_safer_text,
      ai_response: nextReport,
      report_status: 'completed'
    });

    if (error) throw error;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) {
      if (!projectId) setErrorMsg('Please select a project before running a review.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setReport(null);
    setSavedAsset(null);

    try {
      const assetContext = await buildAsset();
      const nextReport = await runEdgeReview(assetContext);
      await saveReport(assetContext.assetId, nextReport);
      setSavedAsset({ id: assetContext.assetId, label: assetContext.assetLabel, publicUrl: assetContext.publicUrl });
      setReport(nextReport);
    } catch (error: any) {
      setErrorMsg(error?.message || 'Compliance review failed. Please try again.');
      setReport(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-800">Compliance Review Center</h2>
            <SectionInfo
              label="Compliance Review Center"
              description="Use this workspace to submit text, documents, images, or URLs for compliance review."
            />
          </div>
          <p className="text-sm text-slate-500">
            {projectName ? `${projectName} claims, disclosures, and promotional material review.` : 'Select a project to review claims, disclosures, and promotional material.'}
          </p>
        </div>
      </div>

      {!projectId && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-700">
          Please select a project before running a compliance review.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {inputOptions.map(option => (
          <button
            key={option.id}
            type="button"
            onClick={() => handleInputChange(option.id)}
            disabled={isSubmitting}
            className={`text-left bg-white rounded-2xl border p-3 shadow-sm transition-all min-h-[96px] disabled:opacity-60 ${
              activeInput === option.id ? 'border-indigo-500 ring-4 ring-indigo-500/10' : 'border-slate-100 hover:border-slate-200'
            }`}
          >
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center mb-2 ${
              activeInput === option.id ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-500'
            }`}>
              <option.icon className="w-4 h-4" />
            </div>
            <div className="font-bold text-slate-900 text-sm">{option.label}</div>
            <p className="text-[11px] text-slate-500 mt-1 leading-snug">{option.description}</p>
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-900">{activeOption.label}</h3>
                <SectionInfo
                  label={activeOption.label}
                  description="Add the content you want reviewed here, then run the compliance review when it is ready."
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{activeOption.description}</p>
            </div>
            <activeOption.icon className="w-4 h-4 text-indigo-600" />
          </div>

          <div className="p-4 space-y-3">
            {activeInput === 'text' && (
              <textarea
                value={reviewText}
                onChange={event => setReviewText(event.target.value)}
                disabled={isSubmitting}
                placeholder="Paste claim copy, ad text, testimonial wording, product descriptions, or disclosure language..."
                className="w-full min-h-[150px] resize-y rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 disabled:bg-slate-50"
              />
            )}

            {activeInput === 'url' && (
              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400">Webpage URL</label>
                <div className="relative">
                  <Link2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="url"
                    value={reviewUrl}
                    onChange={event => setReviewUrl(event.target.value)}
                    disabled={isSubmitting}
                    placeholder="https://example.com/product-page"
                    className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 disabled:bg-slate-50"
                  />
                </div>
              </div>
            )}

            {activeInput === 'document' && (
              <FileUploadPanel
                icon={Upload}
                title="Upload Document"
                description="Select a PDF, DOCX, or TXT file from your computer."
                accept={FILE_ACCEPT.document}
                selectedFile={selectedFile}
                disabled={isSubmitting}
                onChange={handleFileChange}
              />
            )}

            {activeInput === 'image' && (
              <FileUploadPanel
                icon={FileImage}
                title="Upload Image"
                description="Select a PNG, JPG, JPEG, or WEBP file from your computer."
                accept={FILE_ACCEPT.image}
                selectedFile={selectedFile}
                disabled={isSubmitting}
                onChange={handleFileChange}
              />
            )}

            {isSubmitting && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Running compliance review with OpenAI and saving the result...
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400" />
                Review results will be saved to Supabase.
              </div>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-100 transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
                Run Compliance Review
              </button>
            </div>
          </div>
        </section>

        <aside className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-black text-slate-900">Review Context</h3>
              <SectionInfo
                label="Review Context"
                description="Check the project details that will guide this compliance review."
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">Saved under `ag_claims_review`.</p>
          </div>

          <div className="space-y-2">
            {[
              ['Industry', project?.niche || 'No project selected'],
              ['Target Country', project?.location || 'No project selected'],
              ['Strictness', project?.tone || 'No project selected'],
              ['Review Notes', project?.reviewNotes || 'None']
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400">{label}</div>
                <div className="text-[11px] font-bold text-slate-700 mt-0.5">{value}</div>
              </div>
            ))}
          </div>
        </aside>
      </form>

      <ComplianceReportSection report={report} savedAsset={savedAsset} loading={isSubmitting} />
    </div>
  );
};

interface FileUploadPanelProps {
  icon: typeof Upload;
  title: string;
  description: string;
  accept: string;
  selectedFile: File | null;
  disabled: boolean;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}

const FileUploadPanel: React.FC<FileUploadPanelProps> = ({ icon: Icon, title, description, accept, selectedFile, disabled, onChange }) => (
  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center resize-y overflow-auto min-h-[150px]">
    <Icon className="w-8 h-8 mx-auto text-slate-300 mb-2" />
    <div className="flex items-center justify-center gap-2">
      <h4 className="text-sm font-bold text-slate-800">{title}</h4>
      <SectionInfo
        label={title}
        description="Select a supported file from your computer so it can be reviewed and saved with the project."
      />
    </div>
    <p className="text-xs text-slate-500 mt-1">{description}</p>
    <label className={`mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-100 transition-all ${
      disabled ? 'cursor-not-allowed bg-indigo-300' : 'cursor-pointer bg-indigo-600 hover:bg-indigo-700'
    }`}>
      <Upload className="w-4 h-4" />
      Select File
      <input type="file" accept={accept} className="sr-only" disabled={disabled} onChange={onChange} />
    </label>
    {selectedFile && (
      <div className="mt-3 rounded-xl border border-slate-100 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
        {selectedFile.name} - {Math.max(1, Math.round(selectedFile.size / 1024))} KB
      </div>
    )}
  </div>
);

const ComplianceReportSection: React.FC<{
  report: ComplianceReport | null;
  savedAsset: { id: string; label: string; publicUrl?: string } | null;
  loading: boolean;
}> = ({ report, savedAsset, loading }) => {
  if (loading) {
    return (
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center">
        <Loader2 className="w-8 h-8 mx-auto text-indigo-600 animate-spin mb-3" />
        <div className="flex items-center justify-center gap-2">
          <h3 className="text-lg font-black text-slate-900">Running Compliance Review</h3>
          <SectionInfo
            label="Running Compliance Review"
            description="The agent is checking the submitted content and saving the completed report."
          />
        </div>
        <p className="text-sm text-slate-500 mt-1">The report will appear here as soon as the review finishes.</p>
      </section>
    );
  }

  if (!report) {
    return (
      <section className="bg-white rounded-2xl border border-dashed border-slate-200 shadow-sm p-8 text-center">
        <Sparkles className="w-8 h-8 mx-auto text-slate-300 mb-3" />
        <div className="flex items-center justify-center gap-2">
          <h3 className="text-lg font-black text-slate-900">Compliance Report</h3>
          <SectionInfo
            label="Compliance Report"
            description="Run a review to see the score, risk level, issues, and safer wording suggestions here."
          />
        </div>
        <p className="text-sm text-slate-500 mt-1">Run a review to generate the structured compliance result.</p>
      </section>
    );
  }

  const riskTone = report.risk_level === 'High'
    ? 'bg-rose-50 border-rose-100 text-rose-700'
    : report.risk_level === 'Medium'
      ? 'bg-amber-50 border-amber-100 text-amber-700'
      : 'bg-emerald-50 border-emerald-100 text-emerald-700';

  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-black text-slate-900">Compliance Report</h3>
            <SectionInfo
              label="Compliance Report"
              description="Use this report to review the score, risk level, problems found, and suggested fixes."
            />
          </div>
          <p className="text-sm text-slate-500">
            {savedAsset ? `Saved and linked to ${savedAsset.label}.` : 'Structured review result.'}
          </p>
          {savedAsset?.publicUrl && (
            <a href={savedAsset.publicUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-xs font-bold text-indigo-600 hover:text-indigo-700">
              View uploaded file
            </a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 px-4 py-2">
            <div className="text-[10px] font-black uppercase tracking-widest text-indigo-600">Compliance Score</div>
            <div className="text-2xl font-black text-indigo-700">{report.compliance_score}</div>
          </div>
          <div className={`rounded-xl border px-4 py-2 ${riskTone}`}>
            <div className="text-[10px] font-black uppercase tracking-widest">Risk Level</div>
            <div className="text-2xl font-black">{report.risk_level}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 p-5">
        <ReportList title="Detected Issues" icon={AlertTriangle} items={report.detected_issues} tone="amber" emptyLabel="No detected issues." />
        <ReportList title="Risky Claims" icon={ShieldAlert} items={report.risky_claims} tone="rose" emptyLabel="No risky claims." />
        <ReportList title="Missing Disclosures" icon={FileText} items={report.missing_disclosures} tone="indigo" emptyLabel="No missing disclosures." />
        <ReportList title="Prohibited Wording" icon={AlertCircle} items={report.prohibited_wording} tone="rose" emptyLabel="No prohibited wording." />
        <ReportList title="Safe Areas" icon={ShieldCheck} items={report.safe_areas} tone="emerald" emptyLabel="No safe areas listed." />
        <ReportList title="Recommended Safer Text" icon={ClipboardCheck} items={report.recommended_safer_text} tone="emerald" emptyLabel="No safer text needed." />
      </div>

      <div className="space-y-4 px-5 pb-5">
        <TextPanel title="Corrected / Improved Version" value={report.corrected_improved_version || 'No rewritten version needed.'} />
        {report.consultant_summary ? (
          <ConsultantSummaryPanel summary={report.consultant_summary} fallbackScore={report.compliance_score} fallbackRiskLevel={report.risk_level} />
        ) : (
          <TextPanel title="Final Summary" value={report.final_summary || 'No summary returned.'} />
        )}
      </div>
    </section>
  );
};

interface ReportListProps {
  title: string;
  icon: typeof AlertTriangle;
  items: string[];
  tone: 'amber' | 'indigo' | 'rose' | 'emerald';
  emptyLabel: string;
}

const toneClasses: Record<ReportListProps['tone'], string> = {
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  rose: 'bg-rose-50 text-rose-600 border-rose-100',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100'
};

const ReportList: React.FC<ReportListProps> = ({ title, icon: Icon, items, tone, emptyLabel }) => (
  <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
    <div className="flex items-center gap-2 mb-3">
      <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${toneClasses[tone]}`}>
        <Icon className="w-4 h-4" />
      </div>
      <h4 className="font-black text-slate-900 text-sm">{title}</h4>
      <SectionInfo
        label={title}
        description={reportSectionDescriptions[title] || 'Use this section to review the related compliance findings.'}
      />
    </div>
    <div className="space-y-2">
      {items.length === 0 ? (
        <div className="rounded-xl bg-white border border-slate-100 px-3 py-2 text-xs font-semibold text-slate-400 leading-relaxed">
          {emptyLabel}
        </div>
      ) : (
        items.map(item => (
          <div key={item} className="rounded-xl bg-white border border-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 leading-relaxed">
            {item}
          </div>
        ))
      )}
    </div>
  </div>
);

const summaryRiskClasses: Record<RiskLevel, string> = {
  Safe: 'bg-emerald-50 border-emerald-100 text-emerald-700',
  Medium: 'bg-amber-50 border-amber-100 text-amber-700',
  High: 'bg-rose-50 border-rose-100 text-rose-700'
};

const ConsultantSummaryPanel: React.FC<{
  summary: ConsultantSummary;
  fallbackScore: number;
  fallbackRiskLevel: RiskLevel;
}> = ({ summary, fallbackScore, fallbackRiskLevel }) => {
  const overallScore = summary.overall_result.compliance_score || fallbackScore;
  const overallRisk = summary.overall_result.risk_level || fallbackRiskLevel;
  const expectedRisk = summary.expected_compliance_after_fixes.estimated_risk_level || overallRisk;

  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="font-black text-slate-900 text-sm">Consultant Summary</h4>
            <SectionInfo
              label="Consultant Summary"
              description="Read this plain-language summary to understand the overall result and what to fix next."
            />
          </div>
          <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
            {summary.overall_result.conclusion || 'Review completed with the results shown below.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="rounded-xl bg-white border border-indigo-100 px-3 py-2">
            <div className="text-[9px] font-black uppercase tracking-widest text-indigo-600">Overall Result</div>
            <div className="text-lg font-black text-indigo-700">{overallScore}%</div>
          </div>
          <div className={`rounded-xl border px-3 py-2 ${summaryRiskClasses[overallRisk]}`}>
            <div className="text-[9px] font-black uppercase tracking-widest">Risk Level</div>
            <div className="text-lg font-black">{overallRisk}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SummaryList title="What is Good" icon={CheckCircle2} items={summary.what_is_good} emptyLabel="No compliant areas were highlighted." tone="emerald" />
        <SummaryList title="Recommended Actions" icon={ClipboardCheck} items={summary.recommended_actions} emptyLabel="No additional actions were recommended." tone="indigo" />
      </div>

      <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-xl border flex items-center justify-center bg-rose-50 text-rose-600 border-rose-100">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <h5 className="font-black text-slate-900 text-sm">Issues Found</h5>
          <SectionInfo
            label="Issues Found"
            description="Review each specific problem, why it is risky, and the practical fix."
          />
        </div>

        {summary.issues_found.length === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-xs font-semibold text-slate-400 leading-relaxed">
            No issues found.
          </div>
        ) : (
          <div className="space-y-3">
            {summary.issues_found.map((issue, index) => (
              <div key={`${issue.problematic_text}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Problematic Text</div>
                <div className="text-xs font-bold text-slate-900 leading-relaxed">{issue.problematic_text || 'Not specified.'}</div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 mt-3">
                  <IssueDetail label="Why It Is Risky" value={issue.why_it_is_risky} />
                  <IssueDetail label="Regulation / Reasoning" value={issue.applicable_regulation_or_reasoning} />
                  <IssueDetail label="Practical Fix" value={issue.practical_fix} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h5 className="font-black text-slate-900 text-sm">Expected Compliance After Fixes</h5>
              <SectionInfo
                label="Expected Compliance After Fixes"
                description="Use this estimate to understand how the review may improve after applying the recommendations."
              />
            </div>
            <p className="text-xs font-semibold text-emerald-800 mt-1 leading-relaxed">
              {summary.expected_compliance_after_fixes.explanation || 'Applying the recommendations should improve the compliance position.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="rounded-xl bg-white border border-emerald-100 px-3 py-2">
              <div className="text-[9px] font-black uppercase tracking-widest text-emerald-600">Estimated Score</div>
              <div className="text-lg font-black text-emerald-700">{summary.expected_compliance_after_fixes.estimated_score}%</div>
            </div>
            <div className={`rounded-xl border px-3 py-2 bg-white ${summaryRiskClasses[expectedRisk]}`}>
              <div className="text-[9px] font-black uppercase tracking-widest">Risk Level</div>
              <div className="text-lg font-black">{expectedRisk}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const SummaryList: React.FC<{
  title: string;
  icon: typeof CheckCircle2;
  items: string[];
  emptyLabel: string;
  tone: ReportListProps['tone'];
}> = ({ title, icon: Icon, items, emptyLabel, tone }) => (
  <div className="rounded-2xl border border-slate-100 bg-white p-4">
    <div className="flex items-center gap-2 mb-3">
      <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${toneClasses[tone]}`}>
        <Icon className="w-4 h-4" />
      </div>
      <h5 className="font-black text-slate-900 text-sm">{title}</h5>
      <SectionInfo
        label={title}
        description={reportSectionDescriptions[title] || 'Use this section to review the related summary details.'}
      />
    </div>
    <div className="space-y-2">
      {items.length === 0 ? (
        <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-xs font-semibold text-slate-400 leading-relaxed">
          {emptyLabel}
        </div>
      ) : (
        items.map(item => (
          <div key={item} className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 leading-relaxed">
            {item}
          </div>
        ))
      )}
    </div>
  </div>
);

const IssueDetail: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
    <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">{label}</div>
    <div className="text-xs font-semibold text-slate-600 leading-relaxed">{value || 'Not specified.'}</div>
  </div>
);

const TextPanel: React.FC<{ title: string; value: string }> = ({ title, value }) => (
  <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
    <div className="mb-3 flex items-center gap-2">
      <h4 className="font-black text-slate-900 text-sm">{title}</h4>
      <SectionInfo
        label={title}
        description={
          title === 'Corrected / Improved Version'
            ? 'Use this rewritten version as a safer draft after checking it against your own requirements.'
            : 'Read this summary for the main takeaway from the compliance review.'
        }
      />
    </div>
    <div className="rounded-xl bg-white border border-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 leading-relaxed whitespace-pre-wrap">
      {value}
    </div>
  </div>
);

export default ComplianceReviewCenter;
