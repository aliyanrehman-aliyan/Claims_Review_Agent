
import React, { useState, useMemo, useEffect } from 'react';
import { 
  FolderKanban, 
  FileText, 
  Globe, 
  LogOut, 
  ChevronDown, 
  Loader2,
  BarChart3,
  Settings as SettingsIcon,
  CalendarClock,
  MonitorPlay
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { Tab, Project } from './types';
import ComplianceReviewCenter from './pages/ComplianceReviewCenter';
import ProjectsPage from './pages/Projects';
import Analytics from './pages/Analytics';
import Settings from './pages/Settings';
import MonthlyMonitoring from './pages/MonthlyMonitoring';

const normalizePath = (path: string) => path.replace(/\/+$/, '') || '/';

const getTabFromPath = (path: string): Tab => {
  switch (normalizePath(path)) {
    case '/projects':
      return 'Projects';
    case '/analytics':
      return 'Analytics';
    case '/monthly-monitoring':
    case '/customer-workspace/monthly-monitoring':
      return 'MonthlyMonitoring';
    case '/settings':
      return 'Settings';
    case '/demo':
      return 'Demo';
    case '/customer-workspace':
    case '/customer-workspace/review':
    case '/':
      return 'ReviewCenter';
    default:
      return 'ReviewCenter';
  }
};

const getRouteForTab = (tab: Tab) => {
  switch (tab) {
    case 'Projects':
      return '/projects';
    case 'Analytics':
      return '/analytics';
    case 'MonthlyMonitoring':
      return '/customer-workspace/monthly-monitoring';
    case 'Settings':
      return '/settings';
    case 'Demo':
      return '/demo';
    case 'ReviewCenter':
    default:
      return '/customer-workspace/review';
  }
};

const mapProject = (p: any): Project => ({
  id: p.id,
  name: p.name,
  websiteUrl: p.website_url || '',
  niche: p.industry || '',
  tone: p.compliance_strictness || 'Balanced',
  location: p.target_country || '',
  reviewNotes: p.review_preferences?.reviewNotes || p.review_preferences?.review_notes || '',
  createdAt: p.created_at,
  publishingMode: 'supabase_shared',
});

const App: React.FC = () => {
  const [user, setUser] = useState<any>({ email: 'local@dashboard.dev', id: null });
  const [activeTab, setActiveTab] = useState<Tab>(() => getTabFromPath(window.location.pathname));
  const [projects, setProjects] = useState<Project[]>([]);
  // Initialize from localStorage for persistence
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(localStorage.getItem('selectedProjectId'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (normalizePath(window.location.pathname) === '/') {
      window.history.replaceState(null, '', '/customer-workspace');
    } else if (normalizePath(window.location.pathname) === '/monthly-monitoring') {
      window.history.replaceState(null, '', '/customer-workspace/monthly-monitoring');
    }

    const handlePopState = () => {
      setActiveTab(getTabFromPath(window.location.pathname));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Temporary local dashboard access. Auth screen is disabled for now.
  useEffect(() => {
    let isMounted = true;

    const initDashboard = async () => {
      try {
        setUser({ email: 'local@dashboard.dev', id: null });
        await fetchProjects();
      } catch (error) {
        console.error("Dashboard init error:", error);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initDashboard();

    return () => {
      isMounted = false;
    };
  }, []);

  const fetchProjects = async (preferredSelectedProjectId?: string | null) => {
    try {
      const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
      if (error) {
        console.error("Project fetch error:", error);
        return;
      }
      if (data) {
        const mapped: Project[] = data.map(mapProject);
        setProjects(mapped);

        // Restore a previous explicit selection only if it is still valid.
        const nextSelectedId = preferredSelectedProjectId ?? localStorage.getItem('selectedProjectId');
        const isValid = mapped.some(p => p.id === nextSelectedId);

        if (isValid && nextSelectedId) {
          setSelectedProjectId(nextSelectedId);
        } else {
          setSelectedProjectId(null);
          localStorage.removeItem('selectedProjectId');
        }
      }
    } catch (e) {
      console.error("Unexpected fetchProjects error:", e);
    }
  };

  // Keep localStorage in sync with selectedProjectId state
  useEffect(() => {
    if (selectedProjectId) {
      localStorage.setItem('selectedProjectId', selectedProjectId);
    } else {
      localStorage.removeItem('selectedProjectId');
    }
  }, [selectedProjectId]);

  const activeProject = useMemo(() => 
    projects.find(p => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const sidebarItems = [
    { id: 'ReviewCenter', icon: FileText, label: 'Customer Workspace' },
    { id: 'Analytics', icon: BarChart3, label: 'Analytics' },
    { id: 'Settings', icon: SettingsIcon, label: 'Settings' },
    { id: 'Demo', icon: MonitorPlay, label: 'Demo' },
  ];

  const isWorkspaceTab = (tab: Tab) =>
    tab === 'ReviewCenter' || tab === 'MonthlyMonitoring';

  const requiresProject = (tab: Tab) =>
    tab === 'ReviewCenter' || tab === 'MonthlyMonitoring' || tab === 'Analytics';

  const navigateTo = (tab: Tab, route = getRouteForTab(tab)) => {
    setActiveTab(tab);
    if (normalizePath(window.location.pathname) !== normalizePath(route)) {
      window.history.pushState(null, '', route);
    }
  };

  const handleAddProject = async (newProj: Project, options: { navigateAfterCreate?: boolean } = { navigateAfterCreate: true }) => {
    const insertPayload = {
      name: newProj.name,
      website_url: newProj.websiteUrl.trim() || null,
      industry: newProj.niche,
      target_country: newProj.location,
      compliance_strictness: newProj.tone || 'Balanced',
      review_preferences: {
        reviewNotes: newProj.reviewNotes || ''
      },
      settings_metadata: { source: 'frontend_settings' },
      created_by: null
    };
    
    try {
      const { data, error } = await supabase
        .from('projects')
        .insert(insertPayload)
        .select()
        .single();
      
      if (error) return { error };
      await fetchProjects(data.id);
      setSelectedProjectId(data.id);
      if (options.navigateAfterCreate) {
        navigateTo('ReviewCenter', '/customer-workspace/review');
      }
      return { data: mapProject(data) };
    } catch (e) {
      return { error: e };
    }
  };

  const handleUpdateProject = async (updated: Project) => {
    const { data, error } = await supabase.from('projects').update({
      name: updated.name,
      website_url: updated.websiteUrl.trim() || null,
      industry: updated.niche,
      target_country: updated.location,
      compliance_strictness: updated.tone || 'Balanced',
      review_preferences: {
        reviewNotes: updated.reviewNotes || ''
      },
      settings_metadata: { source: 'frontend_settings' }
    }).eq('id', updated.id).select().single();

    if (error) return { error };

    await fetchProjects(updated.id || selectedProjectId);
    return { data: data ? mapProject(data) : undefined };
  };

  const handleOpenProjectList = () => {
    navigateTo('Projects');
  };

  const handleClearProjectSelection = () => {
    localStorage.removeItem('selectedProjectId');
    setSelectedProjectId(null);
  };

  const handleSignOut = async () => {
    handleClearProjectSelection();
    navigateTo('Projects');
  };

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-50 gap-6">
        <div className="bg-indigo-600 p-4 rounded-3xl shadow-2xl shadow-indigo-200 animate-pulse">
          <Globe className="w-12 h-12 text-white" />
        </div>
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
          <p className="font-bold text-slate-400 uppercase tracking-widest text-[10px]">Restoring Session...</p>
        </div>
      </div>
    );
  }

  const renderEmptyProjectState = () => (
      <div className="h-full flex flex-col items-center justify-center text-slate-400">
        <FolderKanban className="w-16 h-16 mb-4 opacity-10" />
        <p className="text-sm font-semibold">No active project selected yet. Please select a project.</p>
      </div>
    );

  const renderContent = () => {
    if (!activeProject && requiresProject(activeTab)) {
      return renderEmptyProjectState();
    }

    switch (activeTab) {
      case 'ReviewCenter':
        return <ComplianceReviewCenter project={activeProject} />;
      case 'MonthlyMonitoring':
        return <MonthlyMonitoring project={activeProject} />;
      case 'Projects':
        return <ProjectsPage projects={projects} activeProjectId={selectedProjectId || ''} onSelect={(id) => { setSelectedProjectId(id); navigateTo('ReviewCenter', '/customer-workspace/review'); }} onUpdate={handleUpdateProject} />;
      case 'Analytics':
        return <Analytics project={activeProject} />;
      case 'Settings':
        return <Settings project={activeProject} onUpdate={handleUpdateProject} onCreate={(project) => handleAddProject(project, { navigateAfterCreate: false })} />;
      case 'Demo':
        return <div />;
      default:
        return <div className="p-20 text-center">Coming Soon</div>;
    }
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col border-r border-slate-800">
        <div className="p-6 flex items-center gap-3">
          <div className="bg-indigo-600 p-2 rounded-lg"><Globe className="w-6 h-6 text-white" /></div>
          <h1 className="text-xl font-bold text-white tracking-tight">Compliance & Claims Review Agent</h1>
        </div>
        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto custom-scrollbar">
          {sidebarItems.map((item) => {
            const itemTab = item.id as Tab;
            const disabled = !activeProject && requiresProject(itemTab);
            const isActive = item.id === 'ReviewCenter' ? isWorkspaceTab(activeTab) : activeTab === item.id;

            return (
              <div key={item.id} className="space-y-1">
                <button
                  disabled={disabled}
                  onClick={() => navigateTo(itemTab, item.id === 'ReviewCenter' ? '/customer-workspace' : getRouteForTab(itemTab))}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    disabled
                      ? 'cursor-not-allowed text-slate-600 opacity-60'
                      : isActive
                        ? 'bg-indigo-600 text-white'
                        : 'hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </button>
                {item.id === 'ReviewCenter' && (
                  <button
                    disabled={!activeProject}
                    onClick={() => navigateTo('MonthlyMonitoring')}
                    className={`ml-7 w-[calc(100%-1.75rem)] flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                      !activeProject
                        ? 'cursor-not-allowed text-slate-600 opacity-60'
                        : activeTab === 'MonthlyMonitoring'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    Monthly Monitoring
                  </button>
                )}
              </div>
            );
          })}
        </nav>
        <div className="p-4 border-t border-slate-800 space-y-1">
          <button onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-rose-400 hover:bg-rose-500/10 transition-colors">
            <LogOut className="w-4 h-4" /> Clear Selection
          </button>
        </div>
      </aside>
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 z-10">
          <div className="flex items-center gap-4">
            <button className="flex items-center gap-2 bg-slate-100 px-4 py-1.5 rounded-full text-sm font-semibold text-slate-700 border border-slate-200 transition-all hover:bg-slate-200" onClick={() => navigateTo('Projects')}>
              <div className={`w-2 h-2 rounded-full ${activeProject ? 'bg-green-500' : 'bg-slate-300'}`}></div>
              {activeProject?.name || 'Select Project'}
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={handleClearProjectSelection}
              disabled={!activeProject}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-500 transition-all hover:bg-slate-50 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear Selection
            </button>
            <button
              onClick={handleOpenProjectList}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                activeTab === 'Projects'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:text-slate-700'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Project List
            </button>
            <span className="text-slate-300">|</span>
            <div className="text-xs text-slate-500 uppercase tracking-widest font-bold">
              {activeTab === 'MonthlyMonitoring' ? 'Customer Workspace / Monthly Monitoring' : isWorkspaceTab(activeTab) ? 'Customer Workspace' : activeTab}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs">{user?.email?.[0]?.toUpperCase() || 'A'}</div>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-8 custom-scrollbar">{renderContent()}</main>
      </div>
    </div>
  );
};

export default App;
