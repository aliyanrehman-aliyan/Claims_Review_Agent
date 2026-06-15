import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Target
} from 'lucide-react';
import { Project } from '../types';
import SectionInfo from '../components/SectionInfo';

interface SettingsProps {
  project: Project | null;
  onUpdate: (project: Project) => Promise<void> | void;
  onCreate: (project: Project) => Promise<{ data?: Project; error?: any }>;
}

const STRICTNESS_OPTIONS = ['Balanced', 'Conservative', 'Strict', 'Regulated'];

const getInitialFormData = (project: Project | null) => ({
  projectName: project?.name || '',
  websiteUrl: project?.websiteUrl || '',
  industry: project?.niche || '',
  targetCountry: project?.location || '',
  complianceStrictness: project?.tone || 'Balanced',
  reviewNotes: project?.reviewNotes || ''
});

const Settings: React.FC<SettingsProps> = ({ project, onUpdate, onCreate }) => {
  const [activeStep, setActiveStep] = useState('profile');
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showThankYouModal, setShowThankYouModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [formData, setFormData] = useState(() => getInitialFormData(project));
  const isOnboarding = !project;
  const displayName = formData.projectName.trim() || (isOnboarding ? 'New Review Project' : project?.name || 'Review Project');

  useEffect(() => {
    setFormData(getInitialFormData(project));
    setSaved(false);
    setErrorMsg(null);
  }, [project]);

  useEffect(() => {
    if (!showThankYouModal) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowThankYouModal(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showThankYouModal]);

  const steps = [
    { id: 'profile', title: 'Business Profile', description: 'Agent introduction', icon: Building2 },
    { id: 'details', title: 'Compliance Configuration', description: 'Review rules and risk settings', icon: ShieldCheck }
  ];

  const currentIndex = steps.findIndex(step => step.id === activeStep);
  const inputClass = 'w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all text-xs text-slate-900 placeholder:text-slate-400 disabled:opacity-50';
  const labelClass = 'text-[9px] font-black text-slate-400 uppercase tracking-widest';
  const compactCard = 'bg-white border border-slate-100 rounded-2xl p-3 shadow-sm';
  const denseCard = 'bg-white border border-slate-100 rounded-2xl p-2 shadow-sm';

  const goNext = () => {
    if (activeStep === 'profile') setActiveStep('details');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (!formData.projectName.trim()) {
      setActiveStep('details');
      setErrorMsg('Please complete the review project name.');
      return;
    }

    if (formData.websiteUrl.trim()) {
      try {
        new URL(formData.websiteUrl);
      } catch {
        setActiveStep('details');
        setErrorMsg('Please enter a valid website URL or leave it blank.');
        return;
      }
    }

    if (!formData.industry.trim() || !formData.targetCountry.trim()) {
      setActiveStep('details');
      setErrorMsg('Please complete the industry and target country.');
      return;
    }

    setIsSaving(true);
    setSaved(false);

    const updatedProject: Project = {
      ...(project || {}),
      id: project?.id || '',
      name: formData.projectName.trim(),
      websiteUrl: formData.websiteUrl.trim(),
      niche: formData.industry.trim(),
      location: formData.targetCountry.trim(),
      tone: formData.complianceStrictness,
      reviewNotes: formData.reviewNotes.trim(),
      createdAt: project?.createdAt || new Date().toISOString(),
      publishingMode: 'supabase_shared',
      apiBaseUrl: '',
      apiKey: ''
    };

    try {
      const result = isOnboarding ? await onCreate(updatedProject) : await onUpdate(updatedProject);
      if (result && typeof result === 'object' && 'error' in result && result.error) throw result.error;
      setSaved(true);
      setShowThankYouModal(true);
      window.setTimeout(() => setSaved(false), 2400);
    } catch (error: any) {
      setErrorMsg(error?.message || 'Failed to save compliance settings.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto animate-in fade-in duration-500">
      <div className="bg-white rounded-[2rem] border border-slate-100 shadow-xl shadow-slate-200/50 overflow-hidden min-h-[calc(100vh-8rem)] flex">
        <aside className="w-72 bg-slate-950 text-slate-300 p-5 flex flex-col">
          <button className="text-slate-400 text-xs font-semibold mb-5 flex items-center gap-2 cursor-default">
            <span className="text-lg leading-none">&lsaquo;</span>
            {isOnboarding ? 'Review Project Setup' : 'Review Project Settings'}
          </button>

          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-950">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white leading-tight truncate">{displayName}</h2>
              <p className="text-[11px] text-slate-400 font-medium">Compliance & Claims Review Agent</p>
            </div>
          </div>

          <nav className="space-y-2">
            {steps.map((step, index) => (
              <button
                key={step.id}
                type="button"
                onClick={() => setActiveStep(step.id)}
                className={`w-full text-left p-3 rounded-xl flex items-center gap-3 transition-all ${
                  activeStep === step.id ? 'bg-white/10 text-white shadow-lg' : 'text-slate-500 hover:bg-white/5 hover:text-slate-300'
                }`}
              >
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  activeStep === step.id ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-500'
                }`}>
                  <step.icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold">{step.title}</div>
                  <div className="text-[10px] text-slate-500 truncate">{step.description}</div>
                </div>
                <div className={`ml-auto w-4 h-4 rounded-full border ${
                  index <= currentIndex ? 'border-indigo-500 bg-indigo-500' : 'border-slate-700'
                }`} />
              </button>
            ))}
          </nav>
        </aside>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-w-0">
          <div className="px-5 py-3 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                {activeStep === 'profile' && <Building2 className="w-4 h-4" />}
                {activeStep === 'details' && <ShieldCheck className="w-4 h-4" />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-black text-slate-900 leading-tight">
                    {activeStep === 'profile' && 'Business Profile'}
                    {activeStep === 'details' && 'Compliance Configuration'}
                  </h1>
                  <SectionInfo
                    label={activeStep === 'profile' ? 'Business Profile' : 'Compliance Configuration'}
                    description={
                      activeStep === 'profile'
                        ? 'Use this step to introduce the business and prepare the project for compliance reviews.'
                        : 'Use this step to set the project details, country, strictness, and review notes.'
                    }
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {activeStep === 'profile' && 'Configure the review agent for claims, disclosures, and risk analysis.'}
                  {activeStep === 'details' && 'Set the industry, target country, strictness, and optional review context.'}
                </p>
              </div>
            </div>
            {errorMsg && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <div className="flex-1 p-3 overflow-visible bg-slate-50/60">
            {activeStep === 'profile' && (
              <div className="space-y-3 max-w-5xl">
                <div className={compactCard}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-slate-900">{isOnboarding ? 'Set up a compliance review project' : `Welcome to ${displayName}`}</h3>
                        <SectionInfo
                          label="Compliance Review Project"
                          description="Use this area to understand what the agent reviews before moving to the project settings."
                        />
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed mt-1 max-w-3xl">
                        Compliance & Claims Review Agent helps teams review marketing copy, webpages, documents, images, testimonials, disclosures, and risky claims before publication.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={goNext}
                      className="shrink-0 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 flex items-center gap-2 shadow-lg shadow-indigo-100"
                    >
                      Next
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <div className={compactCard}>
                    <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 mb-1">Claims Review</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">Identify unsupported, absolute, misleading, or high-risk claims.</p>
                  </div>
                  <div className={compactCard}>
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                      <FileText className="w-4 h-4" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 mb-1">Disclosure Checks</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">Flag missing disclaimers, unclear conditions, and poor disclosure placement.</p>
                  </div>
                  <div className={compactCard}>
                    <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-2">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 mb-1">Risk Scoring</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">Prepare structured reports with scores, risk levels, issues, and safer wording.</p>
                  </div>
                </div>
              </div>
            )}

            {activeStep === 'details' && (
              <div className="space-y-1.5 max-w-5xl">
                <div className={denseCard}>
                  <div className="mb-0.5 flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Compliance Profile</h3>
                    <SectionInfo
                      label="Compliance Profile"
                      description="Fill in these fields so each review uses the right business, market, and compliance context."
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">These settings prepare future records and queries for the `ag_claims_review` schema.</p>
                </div>

                <div className={`${denseCard} space-y-2`}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className={`${labelClass} flex items-center gap-1`}>
                        <span>Review Project Name</span>
                        <SectionInfo
                          size="compact"
                          label="Review Project Name"
                          description="What this is: the name of this compliance review project. Why we ask: it helps you identify the right workspace. AI use: it labels the review context but does not decide compliance by itself. Required. Example: Wellness Ads Review."
                        />
                      </div>
                      <input required className={inputClass} value={formData.projectName} onChange={event => setFormData({ ...formData, projectName: event.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <div className={`${labelClass} flex items-center gap-1`}>
                        <span>Optional Website URL</span>
                        <SectionInfo
                          size="compact"
                          label="Website URL"
                          description="What this is: the main website for the business or product. Why we ask: it gives helpful background when available. AI use: it can use the site context to understand the brand and offer during reviews. Optional. Example: https://example.com."
                        />
                      </div>
                      <div className="relative">
                        <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input type="url" className={`${inputClass} pl-10`} value={formData.websiteUrl} onChange={event => setFormData({ ...formData, websiteUrl: event.target.value })} />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <div className={`${labelClass} flex items-center gap-1`}>
                        <span>Industry</span>
                        <SectionInfo
                          size="compact"
                          label="Industry"
                          description="What this is: the business category being reviewed. Why we ask: different industries have different compliance risks. AI use: it checks claims against the right type of business context. Required. Example: Healthcare, finance, real estate."
                        />
                      </div>
                      <div className="relative">
                        <Target className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input required className={`${inputClass} pl-10`} placeholder="Healthcare, finance, real estate..." value={formData.industry} onChange={event => setFormData({ ...formData, industry: event.target.value })} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className={`${labelClass} flex items-center gap-1`}>
                        <span>Target Country</span>
                        <SectionInfo
                          size="compact"
                          label="Target Country"
                          description="What this is: the country or market where the content will be used. Why we ask: compliance expectations vary by location. AI use: it considers the selected market when judging wording, disclosures, and risk. Required. Example: UAE or United States."
                        />
                      </div>
                      <input required className={inputClass} placeholder="UAE, United States, United Kingdom..." value={formData.targetCountry} onChange={event => setFormData({ ...formData, targetCountry: event.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <div className={`${labelClass} flex items-center gap-1`}>
                        <span>Compliance Strictness</span>
                        <SectionInfo
                          size="compact"
                          label="Compliance Strictness"
                          description="What this is: how cautious the review should be. Why we ask: some teams need stricter reviews than others. AI use: it adjusts how strongly it flags claims, disclosures, and risky language. Required. Example: Balanced for normal review, Strict for higher caution."
                        />
                      </div>
                      <select className={`${inputClass} appearance-none`} value={formData.complianceStrictness} onChange={event => setFormData({ ...formData, complianceStrictness: event.target.value })}>
                        {STRICTNESS_OPTIONS.map(option => <option key={option}>{option}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className={`${labelClass} flex items-center gap-1`}>
                      <span>Optional Review Notes</span>
                      <SectionInfo
                        size="compact"
                        label="Review Notes"
                        description="What this is: extra business context or review instructions. Why we ask: it lets you tell the reviewer what matters most. AI use: it uses these notes to focus the compliance review and recommendations. Optional. Example: Watch for medical benefit claims and required disclaimers."
                      />
                    </div>
                    <textarea
                      className={`${inputClass} min-h-[64px] resize-y`}
                      placeholder="Add any business context, regional concerns, or review focus for the AI."
                      value={formData.reviewNotes}
                      onChange={event => setFormData({ ...formData, reviewNotes: event.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 px-5 py-2.5 flex items-center justify-between bg-white">
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Step {currentIndex + 1} of 2</div>
            <div className="flex items-center gap-3">
              {saved && (
                <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  Saved
                </div>
              )}
              {activeStep === 'profile' ? (
                <button type="button" onClick={goNext} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 flex items-center gap-2 shadow-lg shadow-indigo-200">
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button type="submit" disabled={isSaving} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-indigo-200">
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save Review Project
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {showThankYouModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-sm animate-in fade-in duration-200"
          onMouseDown={() => setShowThankYouModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="thank-you-title"
        >
          <div
            className="w-full max-w-sm rounded-[1.75rem] border border-slate-100 bg-white p-6 text-center shadow-2xl shadow-slate-900/20 animate-in zoom-in-95 fade-in duration-200"
            onMouseDown={event => event.stopPropagation()}
          >
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 id="thank-you-title" className="text-xl font-black text-slate-900">Thank You!</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Your compliance review settings have been saved successfully. These preferences will guide future claims review workflows.
            </p>
            <button
              type="button"
              onClick={() => setShowThankYouModal(false)}
              className="mt-5 w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-100 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-500/15"
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
