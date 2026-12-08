import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  MapPin,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  INDIA_FILTER_LOCATIONS,
  INR_SALARY_FILTER_OPTIONS,
} from '../lib/india.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  EmptyState,
  ErrorBanner,
  IndiaLocationSelect,
  LoadingRows,
  MatchScoreDisplay,
  StageIndicator,
  formatDateShort,
  formatSalaryRange,
} from './ui/Common.tsx';
import type {
  AppView,
  ApplicationRecord,
  CandidateProfile,
  Job,
  ResumeItem,
} from '../types.ts';

interface CandidateViewProps {
  onNavigate: (
    view: AppView,
    opts?: { jobId?: number; applicationId?: number }
  ) => void;
}

export const CandidateDashboardView: React.FC<CandidateViewProps> = ({
  onNavigate,
}) => {
  const [recs, setRecs] = useState<Job[]>([]);
  const [hasResumeOrSkills, setHasResumeOrSkills] = useState(false);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [resumesList, setResumesList] = useState<ResumeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ recommendations: Job[]; hasResumeOrSkills: boolean }>(
        '/api/candidate/recommendations'
      ),
      apiFetch<{ applications: ApplicationRecord[] }>(
        '/api/candidate/applications'
      ),
      apiFetch<{ resumes: ResumeItem[] }>('/api/resumes'),
    ])
      .then(([recRes, appRes, resRes]) => {
        setRecs(recRes.recommendations);
        setHasResumeOrSkills(recRes.hasResumeOrSkills);
        setApps(appRes.applications);
        setResumesList(resRes.resumes);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Load failed.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingRows count={4} />;

  const interviewsCount = apps.filter((a) => Boolean(a.application.interviewAt)).length;
  const scoredApps = apps.filter((a) => typeof a.analysis?.matchScore === 'number');
  const avgFit =
    scoredApps.length > 0
      ? Math.round(
          scoredApps.reduce((s, a) => s + (a.analysis?.matchScore || 0), 0) /
            scoredApps.length
        )
      : null;

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {/* Candidate KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Uploaded Resumes</p>
          <p className="font-mono text-2xl font-bold text-[#17243A] mt-2 tabular-nums">
            {resumesList.length}
          </p>
          <button
            onClick={() => onNavigate('resume-manager')}
            className="text-xs text-[#4E9A91] font-medium mt-1 hover:underline"
          >
            {resumesList.length === 0 ? 'Upload PDF or DOCX' : 'Manage library'}
          </button>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Active Applications</p>
          <p className="font-mono text-2xl font-bold text-[#17243A] mt-2 tabular-nums">
            {apps.length}
          </p>
          <button
            onClick={() => onNavigate('candidate-applications')}
            className="text-xs text-[#526783] mt-1 hover:underline"
          >
            Track stages
          </button>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Avg Role Compatibility</p>
          <p className="font-mono text-2xl font-bold text-[#4E9A91] mt-2 tabular-nums">
            {avgFit !== null ? `${avgFit}%` : '—'}
          </p>
          <p className="text-xs text-[#526783] mt-1">Across applied roles</p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Upcoming Interviews</p>
          <p className="font-mono text-2xl font-bold text-[#15803D] mt-2 tabular-nums">
            {interviewsCount}
          </p>
          <p className="text-xs text-[#526783] mt-1">Scheduled with teams</p>
        </div>
      </div>

      {!hasResumeOrSkills && (
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#17243A]">
              Upload your resume to unlock tailored role recommendations
            </h2>
            <p className="text-xs text-[#526783] mt-1">
              We extract your skills and experience from PDF or DOCX to rank open roles and highlight skill gaps before you apply.
            </p>
          </div>
          <button
            onClick={() => onNavigate('resume-manager')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#17243A] rounded-lg whitespace-nowrap shrink-0"
          >
            Upload Resume
          </button>
        </div>
      )}

      {/* Recommended Roles */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E2DA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4E9A91]" />
            <h2 className="text-base font-semibold text-[#17243A]">
              Personalized Job Recommendations
            </h2>
          </div>
          <button
            onClick={() => onNavigate('find-jobs')}
            className="text-xs font-semibold text-[#4E9A91] hover:underline"
          >
            Explore All Jobs
          </button>
        </div>

        <div className="divide-y divide-[#E4E2DA]">
          {recs.map((job) => (
            <div
              key={job.id}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F7F6F2]/60 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs text-[#7A8491]">
                  {job.company?.name} · {job.location} ({job.workMode})
                </p>
                <h3 className="text-sm font-semibold text-[#17243A] mt-0.5">
                  {job.title}
                </h3>
                {job.matchedSkills && job.matchedSkills.length > 0 && (
                  <p className="text-xs text-[#4E9A91] mt-1 truncate">
                    Matched: {job.matchedSkills.join(', ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-4 shrink-0">
                {typeof job.estimatedFit === 'number' && (
                  <span className="font-mono text-sm font-semibold text-[#17243A] tabular-nums">
                    {job.estimatedFit}% Est. Fit
                  </span>
                )}
                <button
                  onClick={() => onNavigate('job-details', { jobId: job.id })}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#17243A] rounded-lg whitespace-nowrap"
                >
                  <span>{job.hasApplied ? 'Applied' : 'View Role'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Applications */}
      {apps.length > 0 && (
        <div className="bg-white border border-[#E4E2DA] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E2DA] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#17243A]">
              Recent Applications
            </h2>
            <button
              onClick={() => onNavigate('candidate-applications')}
              className="text-xs font-semibold text-[#4E9A91] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-[#E4E2DA]">
            {apps.slice(0, 4).map((item) => (
              <div
                key={item.application.id}
                className="px-6 py-4 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#17243A] truncate">
                    {item.job.title}
                  </p>
                  <p className="text-xs text-[#7A8491] mt-0.5">
                    {item.company?.name} · Applied{' '}
                    {formatDateShort(item.application.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <StageIndicator stage={item.application.stage} />
                  <MatchScoreDisplay score={item.analysis?.matchScore} />
                  <button
                    onClick={() =>
                      onNavigate('match-analysis', {
                        applicationId: item.application.id,
                      })
                    }
                    className="text-xs font-semibold text-[#17243A] hover:text-[#4E9A91] whitespace-nowrap"
                  >
                    Feedback
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const CandidateProfileView: React.FC = () => {
  const { refreshSession } = useAuth();
  const [form, setForm] = useState<Partial<CandidateProfile>>({
    fullName: '',
    headline: '',
    location: '',
    yearsExperience: 0,
    highestEducation: '',
    skills: [],
    summary: '',
    linkedinUrl: '',
    portfolioUrl: '',
  });
  const [skillsText, setSkillsText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ profile: CandidateProfile }>('/api/candidate/profile')
      .then((res) => {
        if (res.profile) {
          setForm(res.profile);
          setSkillsText((res.profile.skills || []).join(', '));
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Load failed.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const skills = skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ profile: CandidateProfile }>(
        '/api/candidate/profile',
        {
          method: 'PUT',
          body: JSON.stringify({ ...form, skills }),
        }
      );
      setForm(res.profile);
      setSkillsText((res.profile.skills || []).join(', '));
      setSavedMsg('Candidate profile updated.');
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="max-w-3xl bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#17243A]">Professional Profile</h2>
        <p className="text-sm text-[#7A8491] mt-1">
          Used alongside your uploaded resume for personalized job recommendations and applications.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {savedMsg && (
        <div className="flex items-center gap-2 bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
          <CheckCircle2 className="w-4 h-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Full Name</label>
            <input
              type="text"
              required
              value={form.fullName || ''}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Professional Headline
            </label>
            <input
              type="text"
              value={form.headline || ''}
              onChange={(e) => setForm({ ...form, headline: e.target.value })}
              placeholder="Senior Product Engineer"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Location (India)</label>
            <IndiaLocationSelect
              value={form.location || ''}
              onChange={(val) => setForm({ ...form, location: val })}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Years of Experience
            </label>
            <input
              type="number"
              min={0}
              max={45}
              value={form.yearsExperience ?? 0}
              onChange={(e) =>
                setForm({ ...form, yearsExperience: Number(e.target.value) })
              }
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D1C7] rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5">
            Highest Education
          </label>
          <input
            type="text"
            value={form.highestEducation || ''}
            onChange={(e) =>
              setForm({ ...form, highestEducation: e.target.value })
            }
            placeholder="B.Tech in Computer Science"
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5">
            Core Skills (comma-separated)
          </label>
          <input
            type="text"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="TypeScript, React, PostgreSQL, AWS"
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5">
            Professional Summary
          </label>
          <textarea
            rows={4}
            value={form.summary || ''}
            onChange={(e) => setForm({ ...form, summary: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">LinkedIn URL</label>
            <input
              type="url"
              value={form.linkedinUrl || ''}
              onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
              placeholder="https://linkedin.com/in/..."
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Portfolio / GitHub URL
            </label>
            <input
              type="url"
              value={form.portfolioUrl || ''}
              onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })}
              placeholder="https://github.com/..."
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
};

export const FindJobsView: React.FC<CandidateViewProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [jobsList, setJobsList] = useState<Job[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [q, setQ] = useState('');
  const [skill, setSkill] = useState('');
  const [location, setLocation] = useState('');
  const [workMode, setWorkMode] = useState('All');
  const [employmentType, setEmploymentType] = useState('All');
  const [minSalary, setMinSalary] = useState('');
  const [maxExp, setMaxExp] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (savedOnly && user?.role === 'candidate') {
        const res = await apiFetch<{ jobs: Job[] }>('/api/candidate/saved-jobs');
        setJobsList(res.jobs);
      } else {
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (skill) params.set('skill', skill);
        if (location) params.set('location', location);
        if (workMode !== 'All') params.set('workMode', workMode);
        if (employmentType !== 'All') params.set('employmentType', employmentType);
        if (minSalary) params.set('minSalary', minSalary);
        if (maxExp !== '') params.set('maxExp', maxExp);
        const res = await apiFetch<{ jobs: Job[] }>(
          `/api/jobs?${params.toString()}`
        );
        setJobsList(res.jobs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load jobs.');
    } finally {
      setLoading(false);
    }
  }, [savedOnly, user?.role, q, skill, location, workMode, employmentType, minSalary, maxExp]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleToggleSave = async (jobId: number) => {
    if (!user) {
      onNavigate('auth');
      return;
    }
    try {
      await apiFetch(`/api/candidate/saved-jobs/${jobId}`, { method: 'POST' });
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update saved job.');
    }
  };

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {/* Segmented View Toggle + Filters */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {user?.role === 'candidate' && (
            <div className="inline-flex p-1 bg-[#F7F6F2] rounded-lg">
              <button
                onClick={() => setSavedOnly(false)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  !savedOnly
                    ? 'bg-white text-[#17243A] shadow-sm'
                    : 'text-[#526783]'
                }`}
              >
                All Open Roles
              </button>
              <button
                onClick={() => setSavedOnly(true)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  savedOnly
                    ? 'bg-white text-[#17243A] shadow-sm'
                    : 'text-[#526783]'
                }`}
              >
                Saved Jobs
              </button>
            </div>
          )}
          <span className="text-xs font-mono text-[#7A8491] tabular-nums">
            {jobsList.length} roles available
          </span>
        </div>

        {!savedOnly && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7A8491] absolute left-3 top-2.5" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Role title, company..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#D4D1C7] rounded-lg"
              />
            </div>
            <input
              type="text"
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="Filter by skill (e.g. TypeScript)"
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg"
            />
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
            >
              {INDIA_FILTER_LOCATIONS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value)}
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
            >
              <option value="All">All Work Modes</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="On-site">On-site</option>
            </select>
            <select
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
            >
              <option value="All">All Employment Types</option>
              <option value="Full-time">Full-time</option>
              <option value="Part-time">Part-time</option>
              <option value="Contract">Contract</option>
              <option value="Internship">Internship</option>
            </select>
            <select
              value={minSalary}
              onChange={(e) => setMinSalary(e.target.value)}
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
            >
              {INR_SALARY_FILTER_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={maxExp}
              onChange={(e) => setMaxExp(e.target.value)}
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
            >
              <option value="">Any Experience Level</option>
              <option value="3">Up to 3 yrs required</option>
              <option value="5">Up to 5 yrs required</option>
              <option value="8">Up to 8 yrs required</option>
            </select>
            <button
              onClick={() => {
                setQ('');
                setSkill('');
                setLocation('');
                setWorkMode('All');
                setEmploymentType('All');
                setMinSalary('');
                setMaxExp('');
              }}
              className="px-3 py-2 text-xs font-medium text-[#526783] border border-[#E4E2DA] rounded-lg hover:text-[#17243A]"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <LoadingRows count={4} />
      ) : jobsList.length === 0 ? (
        <EmptyState
          title="No open roles match your filters"
          description="Try broadening your skill, location, or salary filters to view more opportunities."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {jobsList.map((job) => (
            <div
              key={job.id}
              className="bg-white border border-[#E4E2DA] rounded-xl p-6 flex flex-col justify-between hover:border-[#526783] transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#7A8491]">
                      {job.company?.name} · {job.department}
                    </p>
                    <h3 className="text-lg font-semibold text-[#17243A] mt-1">
                      {job.title}
                    </h3>
                  </div>
                  {user?.role === 'candidate' && (
                    <button
                      onClick={() => handleToggleSave(job.id)}
                      className={`p-2 rounded-lg border transition-colors ${
                        job.isSaved
                          ? 'border-[#4E9A91] text-[#4E9A91] bg-[#F7F6F2]'
                          : 'border-[#E4E2DA] text-[#7A8491] hover:text-[#17243A]'
                      }`}
                      title={job.isSaved ? 'Remove bookmark' : 'Save job'}
                    >
                      <Bookmark className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#526783]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {job.location}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{job.workMode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.minExperienceYears}+ yrs</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatSalaryRange(
                      job.salaryMin,
                      job.salaryMax,
                      job.salaryCurrency
                    )}
                  </span>
                </div>

                <p className="text-sm text-[#526783] mt-3 line-clamp-2 leading-relaxed">
                  {job.description}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-[#E4E2DA] flex items-center justify-between gap-4">
                <span className="text-xs text-[#7A8491] truncate">
                  {job.requiredSkills.slice(0, 4).join(' · ')}
                </span>
                <button
                  onClick={() => onNavigate('job-details', { jobId: job.id })}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg whitespace-nowrap shrink-0"
                >
                  {job.hasApplied ? 'View Application' : 'View & Apply'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const MyApplicationsView: React.FC<CandidateViewProps> = ({
  onNavigate,
}) => {
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApps = useCallback(() => {
    setLoading(true);
    apiFetch<{ applications: ApplicationRecord[] }>('/api/candidate/applications')
      .then((res) => setApps(res.applications))
      .catch((err) => setError(err instanceof Error ? err.message : 'Load failed.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  const handleGenerateReport = async (appId: number) => {
    setAnalyzingId(appId);
    setError(null);
    try {
      await apiFetch(`/api/candidate/applications/${appId}/analyze`, {
        method: 'POST',
      });
      loadApps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzingId(null);
    }
  };

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="space-y-5">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {apps.length === 0 ? (
        <EmptyState
          title="No applications submitted yet"
          description="Browse open roles and apply with your PDF or DOCX resume to receive instant qualification feedback."
          actionLabel="Find Jobs"
          onAction={() => onNavigate('find-jobs')}
        />
      ) : (
        <div className="space-y-4">
          {apps.map((item) => (
            <div
              key={item.application.id}
              className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#7A8491]">
                    {item.company?.name} ·{' '}
                    <span className="font-mono">{item.job.jobCode}</span> · Applied{' '}
                    {formatDateShort(item.application.createdAt)}
                  </p>
                  <h3 className="text-lg font-semibold text-[#17243A] mt-0.5">
                    {item.job.title}
                  </h3>
                  <p className="text-xs text-[#526783] mt-1">
                    Submitted resume: {item.resume.fileName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <StageIndicator stage={item.application.stage} />
                  <MatchScoreDisplay score={item.analysis?.matchScore} />
                  {!item.analysis && (
                    <button
                      disabled={analyzingId === item.application.id}
                      onClick={() => handleGenerateReport(item.application.id)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#4E9A91] hover:bg-[#3f827a] rounded-lg whitespace-nowrap disabled:opacity-50"
                    >
                      {analyzingId === item.application.id
                        ? 'Analyzing...'
                        : 'Generate AI Report'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      onNavigate('match-analysis', {
                        applicationId: item.application.id,
                      })
                    }
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg whitespace-nowrap"
                  >
                    Match & Improvement Report
                  </button>
                </div>
              </div>

              {item.application.interviewAt && (
                <div className="flex flex-wrap items-center gap-3 bg-[#F7F6F2] border border-[#E4E2DA] rounded-lg px-4 py-3 text-xs text-[#17243A]">
                  <Calendar className="w-4 h-4 text-[#4E9A91]" />
                  <span className="font-semibold">
                    {item.application.interviewType || 'Interview'} Scheduled:
                  </span>
                  <span className="font-mono">
                    {new Date(item.application.interviewAt).toLocaleString()}
                  </span>
                  {item.application.interviewLocation && (
                    <span>· {item.application.interviewLocation}</span>
                  )}
                </div>
              )}

              {item.analysis && (
                <div className="pt-3 border-t border-[#E4E2DA] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="font-semibold text-[#15803D]">
                      Matched Skills:{' '}
                    </span>
                    <span className="text-[#526783]">
                      {item.analysis.matchedSkills.join(', ') || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#B45309]">
                      Areas to Strengthen:{' '}
                    </span>
                    <span className="text-[#526783]">
                      {item.analysis.missingSkills.join(', ') || 'None identified'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
