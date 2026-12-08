import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Search,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { BrandLogo } from './ui/Common.tsx';
import type { AppView } from '../types.ts';

interface DashboardShellProps {
  activeView: AppView;
  pageTitle: string;
  breadcrumb: string;
  onNavigate: (view: AppView) => void;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  activeView,
  pageTitle,
  breadcrumb,
  onNavigate,
  children,
}) => {
  const { user, company, unreadNotificationsCount, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const recruiterNav: Array<{ view: AppView; label: string; icon: React.ReactNode }> = [
    {
      view: 'recruiter-dashboard',
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      view: 'post-job',
      label: 'Post a Job',
      icon: <PlusCircle className="w-4 h-4" />,
    },
    {
      view: 'manage-jobs',
      label: 'Manage Jobs',
      icon: <Briefcase className="w-4 h-4" />,
    },
    {
      view: 'recruiter-screening',
      label: 'AI Resume Screening',
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      view: 'resume-manager',
      label: 'Resume Manager',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      view: 'recruiter-analytics',
      label: 'Recruitment Analytics',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      view: 'company-profile',
      label: 'Company Profile',
      icon: <Building2 className="w-4 h-4" />,
    },
  ];

  const candidateNav: Array<{ view: AppView; label: string; icon: React.ReactNode }> = [
    {
      view: 'candidate-dashboard',
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      view: 'find-jobs',
      label: 'Find Jobs',
      icon: <Search className="w-4 h-4" />,
    },
    {
      view: 'candidate-applications',
      label: 'My Applications',
      icon: <FileSpreadsheet className="w-4 h-4" />,
    },
    {
      view: 'resume-manager',
      label: 'Resume Manager',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      view: 'candidate-profile',
      label: 'Candidate Profile',
      icon: <User className="w-4 h-4" />,
    },
  ];

  const commonNav: Array<{ view: AppView; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      view: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badge: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
    {
      view: 'settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  const primaryNav =
    user?.role === 'recruiter' ? recruiterNav : candidateNav;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#17243A] text-white">
      <div className="px-6 py-5 border-b border-white/10">
        <button
          onClick={() =>
            onNavigate(
              user?.role === 'recruiter'
                ? 'recruiter-dashboard'
                : 'candidate-dashboard'
            )
          }
          className="text-left"
          aria-label="SPARS dashboard home"
        >
          <BrandLogo variant="dark" />
        </button>
        <p className="text-xs text-white/60 mt-1 truncate">
          {user?.role === 'recruiter'
            ? company?.name || 'Hiring Workspace'
            : user?.fullName || 'Candidate Workspace'}
        </p>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {primaryNav.map((item) => {
          const isActive = activeView === item.view;
          return (
            <button
              key={item.view}
              onClick={() => {
                onNavigate(item.view);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-white/12 text-white'
                  : 'text-white/75 hover:text-white hover:bg-white/6'
              }`}
            >
              <span className={isActive ? 'text-[#4E9A91]' : 'text-white/65'}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
          {commonNav.map((item) => {
            const isActive = activeView === item.view;
            return (
              <button
                key={item.view}
                onClick={() => {
                  onNavigate(item.view);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white/12 text-white'
                    : 'text-white/75 hover:text-white hover:bg-white/6'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className={isActive ? 'text-[#4E9A91]' : 'text-white/65'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#4E9A91] text-white tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="p-4 border-t border-white/10">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {user?.fullName || user?.email}
            </p>
            <p className="text-[11px] text-white/60 capitalize">{user?.role}</p>
          </div>
          <button
            onClick={async () => {
              await logout();
              onNavigate('landing');
            }}
            className="p-2 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition-colors shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F6F2] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{renderSidebarContent()}</div>
          <button
            className="flex-1 bg-[#17243A]/50"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-[#E4E2DA] px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-[#17243A] rounded-lg hover:bg-[#F7F6F2]"
              aria-label="Open menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="min-w-0">
              <p className="text-xs text-[#7A8491] truncate">{breadcrumb}</p>
              <h1 className="text-lg font-bold text-[#17243A] truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('notifications')}
              className="relative p-2 text-[#526783] hover:text-[#17243A] rounded-lg hover:bg-[#F7F6F2] transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#4E9A91]" />
              )}
            </button>

            {user?.role === 'recruiter' ? (
              <button
                onClick={() => onNavigate('post-job')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Post a Job
              </button>
            ) : (
              <button
                onClick={() => onNavigate('find-jobs')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Find Jobs
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
