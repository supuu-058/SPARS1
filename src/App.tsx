import React, { useState } from 'react';
import { AuthProvider, getDefaultViewForRole, useAuth } from './context/AuthContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { DashboardShell } from './components/DashboardShell.tsx';
import {
  AIScreeningView,
  CompanyProfileView,
  ManageJobsView,
  PostJobView,
  RecruiterDashboardView,
  RecruitmentAnalyticsView,
} from './components/RecruiterViews.tsx';
import {
  CandidateDashboardView,
  CandidateProfileView,
  FindJobsView,
  MyApplicationsView,
} from './components/CandidateViews.tsx';
import {
  CandidateMatchAnalysisView,
  JobDetailsView,
  NotificationsView,
  ResumeManagerView,
  SettingsView,
} from './components/SharedViews.tsx';
import { BrandLogo, LoadingRows } from './components/ui/Common.tsx';
import type { AppView } from './types.ts';

function getPageMeta(view: AppView): { title: string; breadcrumb: string } {
  switch (view) {
    case 'recruiter-dashboard':
      return { title: 'Recruiter Overview', breadcrumb: 'Hiring Workspace / Overview' };
    case 'candidate-dashboard':
      return { title: 'Candidate Overview', breadcrumb: 'Career Workspace / Overview' };
    case 'company-profile':
      return { title: 'Company Profile', breadcrumb: 'Hiring Workspace / Organization' };
    case 'candidate-profile':
      return { title: 'Candidate Profile', breadcrumb: 'Career Workspace / Profile' };
    case 'post-job':
      return { title: 'Post a Job', breadcrumb: 'Hiring Workspace / Jobs / Create' };
    case 'manage-jobs':
      return { title: 'Manage Jobs', breadcrumb: 'Hiring Workspace / Jobs' };
    case 'job-details':
      return { title: 'Role Specification', breadcrumb: 'Marketplace / Job Details' };
    case 'find-jobs':
      return { title: 'Find Jobs', breadcrumb: 'Marketplace / Open Roles' };
    case 'resume-manager':
      return { title: 'Resume Manager', breadcrumb: 'Workspace / Resumes' };
    case 'recruiter-screening':
      return { title: 'AI Resume Screening', breadcrumb: 'Hiring Workspace / Screening' };
    case 'match-analysis':
      return { title: 'Candidate Match Analysis', breadcrumb: 'Screening / Match Report' };
    case 'candidate-applications':
      return { title: 'My Applications', breadcrumb: 'Career Workspace / Applications' };
    case 'recruiter-analytics':
      return { title: 'Recruitment Analytics', breadcrumb: 'Hiring Workspace / Analytics' };
    case 'notifications':
      return { title: 'Notifications', breadcrumb: 'Workspace / Activity' };
    case 'settings':
      return { title: 'Settings', breadcrumb: 'Workspace / Account' };
    default:
      return { title: 'SPARS', breadcrumb: 'Workspace' };
  }
}

const AppRouter: React.FC = () => {
  const { user, loading } = useAuth();
  const [view, setView] = useState<AppView>('landing');
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [selectedApplicationId, setSelectedApplicationId] = useState<number | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup');
  const [authRole, setAuthRole] = useState<'recruiter' | 'candidate'>('candidate');

  const navigate = (
    nextView: AppView,
    opts?: {
      jobId?: number;
      applicationId?: number;
      authMode?: 'signin' | 'signup';
      role?: 'recruiter' | 'candidate';
    }
  ) => {
    if (opts?.jobId !== undefined) setSelectedJobId(opts.jobId);
    if (opts?.applicationId !== undefined)
      setSelectedApplicationId(opts.applicationId);
    if (opts?.authMode) setAuthMode(opts.authMode);
    if (opts?.role) setAuthRole(opts.role);
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-8">
        <div className="w-full max-w-md">
          <LoadingRows count={3} />
        </div>
      </div>
    );
  }

  // Force role onboarding if signed in with Google as pending
  if (user && user.role === 'pending') {
    return (
      <AuthPage
        initialMode="signup"
        onNavigate={(v) => navigate(v)}
        onAuthComplete={(r) => navigate(getDefaultViewForRole(r))}
      />
    );
  }

  // Public views when unauthenticated
  if (!user) {
    if (view === 'auth') {
      return (
        <AuthPage
          initialMode={authMode}
          initialRole={authRole}
          onNavigate={(v) => navigate(v)}
          onAuthComplete={(r) => navigate(getDefaultViewForRole(r))}
        />
      );
    }

    if (view === 'find-jobs' || view === 'job-details') {
      return (
        <div className="min-h-screen bg-[#F7F6F2]">
          <header className="sticky top-0 z-30 bg-[#F7F6F2]/95 backdrop-blur-sm border-b border-[#E4E2DA]">
            <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
              <button
                onClick={() => navigate('landing')}
                className="shrink-0"
                aria-label="SPARS home"
              >
                <BrandLogo showSubtitle />
              </button>
              <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#526783]">
                <button
                  onClick={() => navigate('find-jobs')}
                  className="hover:text-[#17243A] whitespace-nowrap"
                >
                  Open Roles
                </button>
                <button
                  onClick={() => navigate('auth', { authMode: 'signin' })}
                  className="hover:text-[#17243A] whitespace-nowrap"
                >
                  Sign In
                </button>
              </nav>
              <button
                onClick={() => navigate('auth', { authMode: 'signup' })}
                className="px-4 py-2 text-sm font-medium text-white bg-[#17243A] rounded-lg whitespace-nowrap shrink-0"
              >
                Get Started
              </button>
            </div>
          </header>
          <main className="max-w-6xl mx-auto px-6 py-8">
            {view === 'find-jobs' ? (
              <FindJobsView onNavigate={navigate} />
            ) : (
              <JobDetailsView jobId={selectedJobId} onNavigate={navigate} />
            )}
          </main>
        </div>
      );
    }

    return <LandingPage onNavigate={navigate} />;
  }

  // Authenticated view routing with role enforcement
  const activeView: AppView =
    view === 'landing' || view === 'auth'
      ? getDefaultViewForRole(user.role)
      : view;

  const meta = getPageMeta(activeView);

  const renderDashboardContent = () => {
    // Role-specific guards
    if (
      user.role === 'candidate' &&
      [
        'recruiter-dashboard',
        'company-profile',
        'post-job',
        'manage-jobs',
        'recruiter-screening',
        'recruiter-analytics',
      ].includes(activeView)
    ) {
      return <CandidateDashboardView onNavigate={navigate} />;
    }

    if (
      user.role === 'recruiter' &&
      [
        'candidate-dashboard',
        'candidate-profile',
        'candidate-applications',
      ].includes(activeView)
    ) {
      return <RecruiterDashboardView onNavigate={navigate} />;
    }

    switch (activeView) {
      case 'recruiter-dashboard':
        return <RecruiterDashboardView onNavigate={navigate} />;
      case 'company-profile':
        return <CompanyProfileView />;
      case 'post-job':
        return <PostJobView onNavigate={navigate} />;
      case 'manage-jobs':
        return <ManageJobsView onNavigate={navigate} />;
      case 'recruiter-screening':
        return <AIScreeningView onNavigate={navigate} />;
      case 'recruiter-analytics':
        return <RecruitmentAnalyticsView />;
      case 'candidate-dashboard':
        return <CandidateDashboardView onNavigate={navigate} />;
      case 'candidate-profile':
        return <CandidateProfileView />;
      case 'find-jobs':
        return <FindJobsView onNavigate={navigate} />;
      case 'candidate-applications':
        return <MyApplicationsView onNavigate={navigate} />;
      case 'job-details':
        return <JobDetailsView jobId={selectedJobId} onNavigate={navigate} />;
      case 'resume-manager':
        return <ResumeManagerView onNavigate={navigate} />;
      case 'match-analysis':
        return (
          <CandidateMatchAnalysisView
            applicationId={selectedApplicationId}
            onNavigate={navigate}
          />
        );
      case 'notifications':
        return <NotificationsView onNavigate={navigate} />;
      case 'settings':
        return <SettingsView />;
      default:
        return user.role === 'recruiter' ? (
          <RecruiterDashboardView onNavigate={navigate} />
        ) : (
          <CandidateDashboardView onNavigate={navigate} />
        );
    }
  };

  return (
    <DashboardShell
      activeView={activeView}
      pageTitle={meta.title}
      breadcrumb={meta.breadcrumb}
      onNavigate={(v) => navigate(v)}
    >
      {renderDashboardContent()}
    </DashboardShell>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
