import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileWarning,
  Gauge,
  ShieldAlert,
  ShieldCheck,
  TrendingUp
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { Project } from '../types';
import SectionInfo from '../components/SectionInfo';

interface AnalyticsProps {
  project: Project | null;
}

interface ReviewReportRow {
  id: string;
  asset_id: string | null;
  compliance_score: number;
  risk_level: 'Safe' | 'Medium' | 'High';
  detected_issues: unknown[];
  missing_disclosures: unknown[];
  risky_claims: unknown[];
  prohibited_words: unknown[];
  recommendations: unknown[];
  created_at: string;
}

interface ReviewAssetRow {
  id: string;
  title: string | null;
  input_method: string;
}

const inputLabels: Record<string, string> = {
  paste_text: 'Paste Text',
  upload_document: 'Document',
  upload_image: 'Image',
  webpage_url: 'Webpage URL'
};

const listItems = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];

  return value
    .map(item => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        return String(record.title || record.issue || record.claim || record.word || record.label || record.text || '').trim();
      }
      return '';
    })
    .filter(Boolean);
};

const Analytics: React.FC<AnalyticsProps> = ({ project }) => {
  const [reports, setReports] = useState<ReviewReportRow[]>([]);
  const [assets, setAssets] = useState<Record<string, ReviewAssetRow>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadProjectAnalytics = async () => {
      if (!project?.id) {
        setReports([]);
        setAssets({});
        setErrorMsg(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      setReports([]);
      setAssets({});

      try {
        const { data: reportData, error: reportError } = await supabase
          .from('review_reports')
          .select('id, asset_id, compliance_score, risk_level, detected_issues, missing_disclosures, risky_claims, prohibited_words, recommendations, created_at')
          .eq('project_id', project.id)
          .eq('report_status', 'completed')
          .order('created_at', { ascending: false });

        if (reportError) throw reportError;

        const nextReports = (reportData || []) as ReviewReportRow[];
        const assetIds = Array.from(new Set(nextReports.map(report => report.asset_id).filter(Boolean))) as string[];
        let nextAssets: Record<string, ReviewAssetRow> = {};

        if (assetIds.length > 0) {
          const { data: assetData, error: assetError } = await supabase
            .from('review_assets')
            .select('id, title, input_method')
            .in('id', assetIds);

          if (assetError) throw assetError;

          nextAssets = Object.fromEntries(
            ((assetData || []) as ReviewAssetRow[]).map(asset => [asset.id, asset])
          );
        }

        if (isMounted) {
          setReports(nextReports);
          setAssets(nextAssets);
        }
      } catch (error: any) {
        if (isMounted) {
          setReports([]);
          setAssets({});
          setErrorMsg(error?.message || 'Failed to load analytics for this project.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadProjectAnalytics();

    return () => {
      isMounted = false;
    };
  }, [project?.id]);

  const analytics = useMemo(() => {
    const totalReviews = reports.length;
    const averageScore = totalReviews
      ? Math.round(reports.reduce((sum, report) => sum + Number(report.compliance_score || 0), 0) / totalReviews)
      : 0;
    const highRisk = reports.filter(report => report.risk_level === 'High').length;
    const mediumRisk = reports.filter(report => report.risk_level === 'Medium').length;
    const safe = reports.filter(report => report.risk_level === 'Safe').length;
    const totalIssues = reports.reduce((sum, report) => {
      return sum
        + listItems(report.detected_issues).length
        + listItems(report.missing_disclosures).length
        + listItems(report.risky_claims).length
        + listItems(report.prohibited_words).length;
    }, 0);

    const violationCounts = new Map<string, number>();
    reports.forEach(report => {
      [
        ...listItems(report.detected_issues),
        ...listItems(report.missing_disclosures),
        ...listItems(report.risky_claims),
        ...listItems(report.prohibited_words)
      ]
        .forEach(issue => violationCounts.set(issue, (violationCounts.get(issue) || 0) + 1));
    });

    const commonViolations = Array.from(violationCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([label, count], index) => ({
        label,
        count,
        color: ['bg-rose-500', 'bg-amber-500', 'bg-indigo-500', 'bg-teal-500'][index] || 'bg-slate-500'
      }));

    const monthlyScores = new Map<string, { label: string; total: number; count: number }>();
    reports.forEach(report => {
      const date = new Date(report.created_at);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const current = monthlyScores.get(key) || { label: date.toLocaleString([], { month: 'short' }), total: 0, count: 0 };
      monthlyScores.set(key, {
        label: current.label,
        total: current.total + Number(report.compliance_score || 0),
        count: current.count + 1
      });
    });

    const complianceTrend = Array.from(monthlyScores.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([, item]) => ({
        month: item.label,
        score: item.count ? Math.round(item.total / item.count) : 0
      }));

    const riskDistribution = [
      { label: 'Safe', value: totalReviews ? Math.round((safe / totalReviews) * 100) : 0, color: 'bg-emerald-500' },
      { label: 'Medium', value: totalReviews ? Math.round((mediumRisk / totalReviews) * 100) : 0, color: 'bg-amber-500' },
      { label: 'High', value: totalReviews ? Math.round((highRisk / totalReviews) * 100) : 0, color: 'bg-rose-500' }
    ];

    return {
      metricCards: [
        { label: 'Total Reviews', value: totalReviews.toString(), icon: ClipboardList, color: 'text-indigo-600', bg: 'bg-indigo-50' },
        { label: 'Average Compliance Score', value: `${averageScore}%`, icon: Gauge, color: 'text-emerald-600', bg: 'bg-emerald-50' },
        { label: 'High Risk Reviews', value: highRisk.toString(), icon: ShieldAlert, color: 'text-rose-600', bg: 'bg-rose-50' },
        { label: 'Medium Risk Reviews', value: mediumRisk.toString(), icon: AlertCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
        { label: 'Safe Reviews', value: safe.toString(), icon: ShieldCheck, color: 'text-teal-600', bg: 'bg-teal-50' },
        { label: 'Total Issues Found', value: totalIssues.toString(), icon: FileWarning, color: 'text-slate-600', bg: 'bg-slate-100' }
      ],
      commonViolations,
      complianceTrend,
      riskDistribution
    };
  }, [reports]);

  if (!project) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-slate-400">
        <BarChart3 className="w-16 h-16 mb-4 opacity-10" />
        <p className="text-sm font-semibold">Select a project to view analytics.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-800">{project.name} Analytics</h2>
            <SectionInfo
              label="Analytics"
              description="Use this page to track saved reviews, risk levels, common issues, and score changes for the selected project."
            />
          </div>
          <p className="text-slate-500">Track saved reviews, risk levels, issue patterns, and score movement for the selected project.</p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
        {analytics.metricCards.map(metric => (
          <div key={metric.label} className="bg-white border border-slate-100 rounded-2xl px-4 py-3 shadow-sm flex flex-col items-center justify-center gap-2 min-h-[122px]">
            <div className={`${metric.bg} ${metric.color} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <metric.icon className="w-5 h-5" />
            </div>
            <div className="text-center">
              <div className="text-2xl font-black text-slate-900 leading-none">{loading ? '-' : metric.value}</div>
              <div className="text-[10px] text-slate-500 font-black uppercase tracking-wider mt-1 leading-tight">{metric.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-black text-slate-800">Compliance Trend</h3>
                <SectionInfo
                  label="Compliance Trend"
                  description="Shows the average compliance score by month so you can see whether reviews are improving."
                />
              </div>
              <p className="text-sm text-slate-500">Average score by review month.</p>
            </div>
            <TrendingUp className="w-5 h-5 text-emerald-600" />
          </div>

          {analytics.complianceTrend.length === 0 ? (
            <EmptyPanel label="No review trend available yet." />
          ) : (
            <div className="h-72 flex items-end gap-4">
              {analytics.complianceTrend.map(item => (
                <div key={item.month} className="flex-1 flex flex-col items-center gap-3 h-full justify-end">
                  <div className="text-xs font-black text-slate-600">{item.score}%</div>
                  <div className="w-full rounded-t-2xl bg-indigo-100 overflow-hidden flex items-end" style={{ height: `${Math.max(item.score, 4)}%` }}>
                    <div className="w-full bg-indigo-600 rounded-t-2xl min-h-[18px]" style={{ height: '100%' }} />
                  </div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">{item.month}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-slate-800">Risk Distribution</h3>
                <SectionInfo
                  label="Risk Distribution"
                  description="Shows how many completed reviews are safe, medium risk, or high risk."
                />
              </div>
              <p className="text-sm text-slate-500">Current review mix.</p>
            </div>
            <BarChart3 className="w-5 h-5 text-indigo-600" />
          </div>

          <div className="space-y-4">
            {analytics.riskDistribution.map(item => (
              <div key={item.label}>
                <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-2">
                  <span>{item.label}</span>
                  <span className="text-slate-900">{item.value}%</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${item.color}`} style={{ width: `${item.value}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
          <div className="mb-1 flex items-center gap-2">
            <h3 className="font-black text-slate-800">Most Common Violations</h3>
            <SectionInfo
              label="Most Common Violations"
              description="Highlights the issues that appear most often across this project's saved reviews."
            />
          </div>
          <p className="text-sm text-slate-500 mb-5">Frequent issue categories across this project.</p>
          {analytics.commonViolations.length === 0 ? (
            <EmptyPanel label="No violations found yet." />
          ) : (
            <div className="space-y-4">
              {analytics.commonViolations.map(item => (
                <div key={item.label} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-2">
                    <span>{item.label}</span>
                    <span>{item.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-white overflow-hidden">
                    <div className={`h-full rounded-full ${item.color}`} style={{ width: `${Math.min(item.count * 20, 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <h3 className="font-black text-slate-800">Review History</h3>
              <SectionInfo
                label="Review History"
                description="Lists completed reviews so you can compare scores, risk levels, dates, and input types."
              />
            </div>
            <p className="text-sm text-slate-500 mt-1">Saved review results for the selected project.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-widest">
                  <th className="px-6 py-4">Review</th>
                  <th className="px-6 py-4">Input Type</th>
                  <th className="px-6 py-4">Score</th>
                  <th className="px-6 py-4">Risk</th>
                  <th className="px-6 py-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {reports.map(report => {
                  const asset = report.asset_id ? assets[report.asset_id] : null;
                  return (
                    <tr key={report.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                            <ClipboardList className="w-4 h-4" />
                          </div>
                          <span className="font-semibold text-slate-800">{asset?.title || 'Compliance Review'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">{asset?.input_method ? inputLabels[asset.input_method] || asset.input_method : 'Review'}</td>
                      <td className="px-6 py-4 text-sm font-black text-slate-900">{report.compliance_score}%</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                          report.risk_level === 'High'
                            ? 'bg-rose-50 text-rose-600'
                            : report.risk_level === 'Medium'
                              ? 'bg-amber-50 text-amber-600'
                              : 'bg-emerald-50 text-emerald-600'
                        }`}>
                          {report.risk_level === 'Safe' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                          {report.risk_level}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-500">{new Date(report.created_at).toLocaleDateString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {reports.length === 0 && <EmptyPanel label="No saved reviews for this project yet." />}
          </div>
        </section>
      </div>
    </div>
  );
};

const EmptyPanel: React.FC<{ label: string }> = ({ label }) => (
  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center text-sm font-semibold text-slate-400">
    {label}
  </div>
);

export default Analytics;
