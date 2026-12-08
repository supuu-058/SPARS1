import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileUp,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch, downloadResumeFile } from '../lib/api.ts';
import { formatInrLpaHint } from '../lib/india.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  EmptyState,
  ErrorBanner,
  IndiaLocationSelect,
  LoadingRows,
  MatchScoreDisplay,
  ResumePreviewModal,
  StageIndicator,
  formatDateShort,
  formatSalaryRange,
} from './ui/Common.tsx';
import type {
  AnalyticsData,
  AppView,
  ApplicationRecord,
  Company,
  Job,
} from '../types.ts';

interface RecruiterViewProps {
  onNavigate: (
    view: AppView,
    opts?: { jobId?: number; applicationId?: number }
  ) => void;
}

export const RecruiterDashboardView: React.FC<RecruiterViewProps> = ({
  onNavigate,
}) => {
  const { refreshSession } = useAuth();
  const [jobsList, setJobsList] = useState<Job[]>([]);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsRes, appsRes] = await Promise.all([
        apiFetch<{ jobs: Job[] }>('/api/recruiter/jobs'),
        apiFetch<{ applications: ApplicationRecord[] }>('/api/recruiter/applications'),
      ]);
      setJobsList(jobsRes.jobs);
      setApps(appsRes.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLoadSample = async () => {
    setSeeding(true);
    setError(null);
    try {
      await apiFetch('/api/recruiter/seed-demo', { method: 'POST' });
      await loadData();
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample pipeline.');
    } finally {
      setSeeding(false);
    }
  };

  if (loading) return <LoadingRows count={5} />;

  const scoredApps = apps.filter((a) => typeof a.analysis?.matchScore === 'number');
  const avgScore =
    scoredApps.length > 0
      ? Math.round(
          scoredApps.reduce((sum, a) => sum + (a.analysis?.matchScore || 0), 0) /
            scoredApps.length
        )
      : 0;
  const shortlistedCount = apps.filter((a) =>
    ['shortlisted', 'interview', 'offer'].includes(a.application.stage)
  ).length;
  const openJobsCount = jobsList.filter((j) => j.status === 'open').length;

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Open Job Postings</p>
          <p className="font-mono text-2xl font-bold text-[#17243A] mt-2 tabular-nums">
            {openJobsCount}
          </p>
          <p className="text-xs text-[#526783] mt-1">
            {jobsList.length} total roles created
          </p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Screened Applicants</p>
          <p className="font-mono text-2xl font-bold text-[#17243A] mt-2 tabular-nums">
            {apps.length}
          </p>
          <p className="text-xs text-[#526783] mt-1">
            {scoredApps.length} AI match analyses stored
          </p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Average Match Score</p>
          <p className="font-mono text-2xl font-bold text-[#4E9A91] mt-2 tabular-nums">
            {avgScore}%
          </p>
          <p className="text-xs text-[#526783] mt-1">Across all active pipelines</p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs font-medium text-[#7A8491]">Shortlisted & Interviewing</p>
          <p className="font-mono text-2xl font-bold text-[#15803D] mt-2 tabular-nums">
            {shortlistedCount}
          </p>
          <p className="text-xs text-[#526783] mt-1">
            {apps.length > 0
              ? `${Math.round((shortlistedCount / apps.length) * 100)}% progression`
              : 'Ready for screening'}
          </p>
        </div>
      </div>

      {jobsList.length === 0 ? (
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-lg font-bold text-[#17243A]">
              Launch your first hiring pipeline
            </h2>
            <p className="text-sm text-[#526783] mt-1 max-w-xl leading-relaxed">
              Create a job description to start accepting candidate applications and uploading resumes for AI screening, or load a sample engineering role with 3 pre-screened applicants to explore ranking immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('post-job')}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors whitespace-nowrap"
            >
              Post a Job
            </button>
            <button
              disabled={seeding}
              onClick={handleLoadSample}
              className="px-4 py-2.5 text-sm font-medium text-[#17243A] bg-[#F7F6F2] border border-[#D4D1C7] hover:border-[#17243A] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {seeding ? 'Loading Sample...' : 'Load Sample Role & Applicants'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Top Ranked Candidates */}
          <div className="lg:col-span-7 bg-white border border-[#E4E2DA] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E2DA] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#17243A]">
                Top Ranked Candidates
              </h2>
              <button
                onClick={() => onNavigate('recruiter-screening')}
                className="text-xs font-semibold text-[#4E9A91] hover:underline whitespace-nowrap"
              >
                Open Screening Board
              </button>
            </div>

            {apps.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#7A8491]">
                No applicants yet. Upload resumes directly in AI Resume Screening or await applications.
              </div>
            ) : (
              <div className="divide-y divide-[#E4E2DA]">
                {apps.slice(0, 6).map((item) => (
                  <div
                    key={item.application.id}
                    className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#F7F6F2]/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#17243A] truncate">
                        {item.candidate?.fullName}
                      </p>
                      <p className="text-xs text-[#7A8491] truncate mt-0.5">
                        {item.job.title} · {item.job.jobCode}
                      </p>
                    </div>
                    <div className="flex items-center gap-5 shrink-0">
                      <StageIndicator stage={item.application.stage} />
                      <MatchScoreDisplay score={item.analysis?.matchScore} />
                      <button
                        onClick={() =>
                          onNavigate('match-analysis', {
                            applicationId: item.application.id,
                          })
                        }
                        className="p-1.5 text-[#526783] hover:text-[#17243A] rounded-lg hover:bg-white"
                        title="View Match Analysis"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Jobs */}
          <div className="lg:col-span-5 bg-white border border-[#E4E2DA] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E2DA] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#17243A]">
                Active Job Postings
              </h2>
              <button
                onClick={() => onNavigate('manage-jobs')}
                className="text-xs font-semibold text-[#4E9A91] hover:underline whitespace-nowrap"
              >
                Manage All
              </button>
            </div>
            <div className="divide-y divide-[#E4E2DA]">
              {jobsList.slice(0, 5).map((job) => (
                <div
                  key={job.id}
                  className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#F7F6F2]/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#17243A] truncate">
                      {job.title}
                    </p>
                    <p className="text-xs text-[#7A8491] mt-0.5">
                      <span className="font-mono">{job.jobCode}</span> · {job.location}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold text-[#17243A] tabular-nums">
                      {job.applicantCount ?? 0} applicants
                    </p>
                    <p className="text-xs text-[#4E9A91] font-mono tabular-nums">
                      {job.avgMatchScore !== null && job.avgMatchScore !== undefined
                        ? `Avg ${job.avgMatchScore}%`
                        : 'No scores yet'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CompanyProfileView: React.FC = () => {
  const { refreshSession } = useAuth();
  const [form, setForm] = useState<Partial<Company>>({
    name: '',
    industry: '',
    size: '50-200 employees',
    website: '',
    headquarters: '',
    description: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ company: Company }>('/api/company')
      .then((res) => {
        if (res.company) setForm(res.company);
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
      const res = await apiFetch<{ company: Company }>('/api/company', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setForm(res.company);
      setSavedMsg('Company profile saved.');
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingRows count={3} />;

  return (
    <div className="max-w-3xl bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#17243A]">Company Organization Profile</h2>
        <p className="text-sm text-[#7A8491] mt-1">
          Displayed to job seekers on your open roles and job detail pages.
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
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Company Name
            </label>
            <input
              type="text"
              required
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Industry
            </label>
            <input
              type="text"
              value={form.industry || ''}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
              placeholder="e.g. Enterprise Software"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Company Size
            </label>
            <select
              value={form.size || '50-200 employees'}
              onChange={(e) => setForm({ ...form, size: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg bg-white focus:outline-none focus:border-[#17243A]"
            >
              <option>1-20 employees</option>
              <option>21-50 employees</option>
              <option>50-200 employees</option>
              <option>201-500 employees</option>
              <option>500+ employees</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Headquarters (India)
            </label>
            <IndiaLocationSelect
              value={form.headquarters || ''}
              onChange={(val) => setForm({ ...form, headquarters: val })}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#263238] mb-1.5">
            Website URL
          </label>
          <input
            type="url"
            value={form.website || ''}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
            placeholder="https://company.in"
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#263238] mb-1.5">
            Company Overview
          </label>
          <textarea
            rows={4}
            value={form.description || ''}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Company Profile'}
        </button>
      </form>
    </div>
  );
};

export const PostJobView: React.FC<RecruiterViewProps> = ({ onNavigate }) => {
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [description, setDescription] = useState('');
  const [reqSkillsInput, setReqSkillsInput] = useState('');
  const [prefSkillsInput, setPrefSkillsInput] = useState('');
  const [minExp, setMinExp] = useState(3);
  const [education, setEducation] = useState("Bachelor's Degree");
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [location, setLocation] = useState('Bengaluru, Karnataka');
  const [workMode, setWorkMode] = useState('Hybrid');
  const [employmentType, setEmploymentType] = useState('Full-time');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/recruiter/jobs', {
        method: 'POST',
        body: JSON.stringify({
          title,
          department,
          description,
          requiredSkills: reqSkillsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          preferredSkills: prefSkillsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          minExperienceYears: minExp,
          educationRequirement: education,
          salaryMin: salaryMin ? Number(salaryMin) : null,
          salaryMax: salaryMax ? Number(salaryMax) : null,
          location,
          workMode,
          employmentType,
        }),
      });
      onNavigate('manage-jobs');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create job.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#17243A]">Create New Job Posting</h2>
        <p className="text-sm text-[#7A8491] mt-1">
          Required skills, preferred skills, experience, and education directly power the AI resume matching rubric.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Job Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Senior Full-Stack Engineer"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Department
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#263238] mb-1.5">
            Job Description & Responsibilities
          </label>
          <textarea
            rows={5}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe core technical scope, collaboration expectations, and measurable outcomes..."
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Required Skills (comma-separated, 45% weight)
            </label>
            <input
              type="text"
              required
              value={reqSkillsInput}
              onChange={(e) => setReqSkillsInput(e.target.value)}
              placeholder="TypeScript, React, Node.js, PostgreSQL"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Preferred Skills (comma-separated, 20% weight)
            </label>
            <input
              type="text"
              value={prefSkillsInput}
              onChange={(e) => setPrefSkillsInput(e.target.value)}
              placeholder="Docker, AWS, GraphQL"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Minimum Experience (Years, 25% weight)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              value={minExp}
              onChange={(e) => setMinExp(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Education Requirement (10% weight)
            </label>
            <input
              type="text"
              value={education}
              onChange={(e) => setEducation(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Location (India)
            </label>
            <IndiaLocationSelect
              value={location}
              onChange={setLocation}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Work Mode
            </label>
            <select
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg bg-white"
            >
              <option>Hybrid</option>
              <option>Remote</option>
              <option>On-site</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Employment Type
            </label>
            <select
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg bg-white"
            >
              <option>Full-time</option>
              <option>Part-time</option>
              <option>Contract</option>
              <option>Internship</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Minimum Annual CTC (INR ₹)
            </label>
            <input
              type="number"
              min={0}
              value={salaryMin}
              onChange={(e) => setSalaryMin(e.target.value)}
              placeholder="1200000"
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
            {salaryMin && (
              <p className="text-[11px] text-[#4E9A91] font-mono mt-1">
                {formatInrLpaHint(salaryMin)}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-[#263238] mb-1.5">
              Maximum Annual CTC (INR ₹)
            </label>
            <input
              type="number"
              min={0}
              value={salaryMax}
              onChange={(e) => setSalaryMax(e.target.value)}
              placeholder="2200000"
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
            />
            {salaryMax && (
              <p className="text-[11px] text-[#4E9A91] font-mono mt-1">
                {formatInrLpaHint(salaryMax)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Publishing...' : 'Publish Job Posting'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('manage-jobs')}
            className="px-4 py-2.5 text-sm font-medium text-[#526783] hover:text-[#17243A]"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};

export const ManageJobsView: React.FC<RecruiterViewProps> = ({ onNavigate }) => {
  const [jobsList, setJobsList] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [editReqSkills, setEditReqSkills] = useState('');
  const [editPrefSkills, setEditPrefSkills] = useState('');
  const [reanalyzeOnSave, setReanalyzeOnSave] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ jobs: Job[] }>('/api/recruiter/jobs');
      setJobsList(res.jobs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch jobs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleStatusChange = async (jobId: number, status: string) => {
    setBusyId(jobId);
    try {
      await apiFetch(`/api/recruiter/jobs/${jobId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReanalyzeAll = async (jobId: number) => {
    setBusyId(jobId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ reanalyzedCount: number }>(
        `/api/recruiter/jobs/${jobId}/reanalyze`,
        { method: 'POST' }
      );
      setNotice(`Re-analyzed ${res.reanalyzedCount} candidate applications with Gemini AI.`);
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-analysis failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (jobId: number) => {
    setBusyId(jobId);
    try {
      await apiFetch(`/api/recruiter/jobs/${jobId}`, { method: 'DELETE' });
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJob) return;
    setBusyId(editingJob.id);
    setError(null);
    try {
      const res = await apiFetch<{ reanalyzedCount: number }>(
        `/api/recruiter/jobs/${editingJob.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: editingJob.title,
            description: editingJob.description,
            minExperienceYears: editingJob.minExperienceYears,
            educationRequirement: editingJob.educationRequirement,
            location: editingJob.location,
            salaryMin: editingJob.salaryMin,
            salaryMax: editingJob.salaryMax,
            requiredSkills: editReqSkills
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            preferredSkills: editPrefSkills
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            reanalyze: reanalyzeOnSave,
          }),
        }
      );
      setEditingJob(null);
      if (res.reanalyzedCount > 0) {
        setNotice(`Job updated and ${res.reanalyzedCount} applicant scores refreshed.`);
      } else {
        setNotice('Job posting updated.');
      }
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="space-y-5">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {notice && (
        <div className="bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
          {notice}
        </div>
      )}

      {jobsList.length === 0 ? (
        <EmptyState
          title="No job postings yet"
          description="Create your first job posting to organize resumes and screen applicants automatically."
          actionLabel="Post a Job"
          onAction={() => onNavigate('post-job')}
        />
      ) : (
        <div className="space-y-4">
          {jobsList.map((job) => (
            <div
              key={job.id}
              className="bg-white border border-[#E4E2DA] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#7A8491]">
                  <span className="font-mono font-semibold text-[#17243A]">
                    {job.jobCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{job.department}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {job.location} ({job.workMode})
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#17243A]">{job.title}</h3>
                <p className="text-xs text-[#526783]">
                  Required: {job.requiredSkills.join(', ')} · {job.minExperienceYears}+ yrs ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatSalaryRange(job.salaryMin, job.salaryMax, job.salaryCurrency)}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <select
                  value={job.status}
                  disabled={busyId === job.id}
                  onChange={(e) => handleStatusChange(job.id, e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium border border-[#D4D1C7] rounded-lg bg-white"
                >
                  <option value="open">Open</option>
                  <option value="paused">Paused</option>
                  <option value="closed">Closed</option>
                </select>

                <button
                  onClick={() => onNavigate('recruiter-screening')}
                  className="px-3 py-1.5 text-xs font-semibold text-[#17243A] bg-[#F7F6F2] border border-[#D4D1C7] rounded-lg hover:border-[#17243A] whitespace-nowrap font-mono tabular-nums"
                >
                  {job.applicantCount ?? 0} Applicants
                </button>

                <button
                  disabled={busyId === job.id || (job.applicantCount ?? 0) === 0}
                  onClick={() => handleReanalyzeAll(job.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#4E9A91] border border-[#D4D1C7] rounded-lg hover:border-[#4E9A91] disabled:opacity-40 whitespace-nowrap"
                  title="Re-run AI screening for all applicants"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-screen</span>
                </button>

                <button
                  onClick={() => {
                    setEditingJob(job);
                    setEditReqSkills(job.requiredSkills.join(', '));
                    setEditPrefSkills(job.preferredSkills.join(', '));
                  }}
                  className="p-2 text-[#526783] hover:text-[#17243A] border border-[#E4E2DA] rounded-lg"
                  title="Edit job"
                >
                  <Edit3 className="w-4 h-4" />
                </button>

                <button
                  disabled={busyId === job.id}
                  onClick={() => handleDelete(job.id)}
                  className="p-2 text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#E4E2DA] rounded-lg"
                  title="Delete job"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editingJob && (
        <div className="fixed inset-0 z-50 bg-[#17243A]/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-[#E4E2DA] rounded-xl w-full max-w-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-[#17243A]">
              Edit Job ({editingJob.jobCode})
            </h3>
            <div>
              <label className="block text-xs font-medium mb-1">Job Title</label>
              <input
                type="text"
                required
                value={editingJob.title}
                onChange={(e) =>
                  setEditingJob({ ...editingJob, title: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={4}
                required
                value={editingJob.description}
                onChange={(e) =>
                  setEditingJob({ ...editingJob, description: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Required Skills
                </label>
                <input
                  type="text"
                  value={editReqSkills}
                  onChange={(e) => setEditReqSkills(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Preferred Skills
                </label>
                <input
                  type="text"
                  value={editPrefSkills}
                  onChange={(e) => setEditPrefSkills(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Location (India)
              </label>
              <IndiaLocationSelect
                value={editingJob.location}
                onChange={(val) =>
                  setEditingJob({ ...editingJob, location: val })
                }
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Min Annual CTC (INR ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingJob.salaryMin ?? ''}
                  onChange={(e) =>
                    setEditingJob({
                      ...editingJob,
                      salaryMin: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="1200000"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#D4D1C7] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Max Annual CTC (INR ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingJob.salaryMax ?? ''}
                  onChange={(e) =>
                    setEditingJob({
                      ...editingJob,
                      salaryMax: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="2200000"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#D4D1C7] rounded-lg"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#263238]">
              <input
                type="checkbox"
                checked={reanalyzeOnSave}
                onChange={(e) => setReanalyzeOnSave(e.target.checked)}
              />
              <span>Automatically re-analyze existing applicants after saving</span>
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingJob(null)}
                className="px-4 py-2 text-sm text-[#526783]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editingJob.id}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#17243A] rounded-lg"
              >
                {busyId === editingJob.id ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const AIScreeningView: React.FC<RecruiterViewProps> = ({ onNavigate }) => {
  const [jobsList, setJobsList] = useState<Job[]>([]);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [minScore, setMinScore] = useState<number>(0);
  const [sortOrder, setSortOrder] = useState<'score_desc' | 'score_asc' | 'newest'>(
    'score_desc'
  );
  const [search, setSearch] = useState('');
  const [uploadJobId, setUploadJobId] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [screeningAppId, setScreeningAppId] = useState<number | null>(null);
  const [pendingRetryFiles, setPendingRetryFiles] = useState<File[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [previewResumeId, setPreviewResumeId] = useState<number | null>(null);
  const [scheduleApp, setScheduleApp] = useState<ApplicationRecord | null>(null);
  const [interviewAt, setInterviewAt] = useState('');
  const [interviewType, setInterviewType] = useState('Video');
  const [interviewLocation, setInterviewLocation] = useState('Video Link');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        jobId: selectedJobId,
        stage: stageFilter,
        minScore: String(minScore),
        search,
        sort: sortOrder,
      });
      const [jobsRes, appsRes] = await Promise.all([
        apiFetch<{ jobs: Job[] }>('/api/recruiter/jobs'),
        apiFetch<{ applications: ApplicationRecord[] }>(
          `/api/recruiter/applications?${params.toString()}`
        ),
      ]);
      setJobsList(jobsRes.jobs);
      setApps(appsRes.applications);
      if (jobsRes.jobs.length > 0) {
        setUploadJobId((prev) => prev || String(jobsRes.jobs[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screening data.');
    } finally {
      setLoading(false);
    }
  }, [selectedJobId, stageFilter, minScore, search, sortOrder]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const performUpload = async (filesToUpload: File[]) => {
    if (filesToUpload.length === 0) return;
    if (!uploadJobId) {
      setError('Select a target job posting before uploading resumes.');
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);
    setWarning(null);
    try {
      const formData = new FormData();
      formData.append('jobId', uploadJobId);
      for (const file of filesToUpload) {
        formData.append('files', file);
      }

      const res = await apiFetch<{
        uploaded: Array<{ candidateName: string; matchScore: number | null; aiScreened?: boolean }>;
        warning?: string;
      }>('/api/resumes/upload', {
        method: 'POST',
        body: formData,
      });

      setPendingRetryFiles(null);
      if (res.warning) {
        setWarning(res.warning);
      } else {
        setNotice(
          `Uploaded and screened ${res.uploaded.length} resume(s) against the job description.`
        );
      }
      await loadAll();
    } catch (err) {
      setPendingRetryFiles(filesToUpload);
      setError(err instanceof Error ? err.message : 'Resume upload & screening failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunScreening = async (appId: number) => {
    setScreeningAppId(appId);
    setError(null);
    setWarning(null);
    try {
      await apiFetch(`/api/recruiter/applications/${appId}/reanalyze`, {
        method: 'POST',
      });
      setNotice('AI qualification screening completed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI screening failed.');
    } finally {
      setScreeningAppId(null);
    }
  };

  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    await performUpload(files);
  };

  const handleStageUpdate = async (appId: number, stage: string) => {
    try {
      await apiFetch(`/api/recruiter/applications/${appId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stage update failed.');
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleApp) return;
    try {
      await apiFetch(`/api/recruiter/applications/${scheduleApp.application.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: 'interview',
          interviewAt,
          interviewType,
          interviewLocation,
        }),
      });
      setScheduleApp(null);
      setNotice('Interview scheduled and candidate notified.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview.');
    }
  };

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {warning && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-4 py-3 rounded-lg text-sm">
          {warning}
        </div>
      )}
      {notice && (
        <div className="bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
          {notice}
        </div>
      )}

      {/* Batch Upload & Screen Bar */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#17243A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#4E9A91]" />
              <span>Upload & Screen Candidate Resumes</span>
            </h2>
            <p className="text-xs text-[#7A8491] mt-1">
              Upload single or multiple PDF/DOCX resumes directly under a job posting to extract skills and calculate transparent 0–100% match scores.
            </p>
          </div>

          {jobsList.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <select
                value={uploadJobId}
                onChange={(e) => setUploadJobId(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-[#D4D1C7] rounded-lg bg-white max-w-xs"
              >
                {jobsList.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobCode} — {j.title}
                  </option>
                ))}
              </select>

              {pendingRetryFiles && !uploading && (
                <button
                  type="button"
                  onClick={() => performUpload(pendingRetryFiles)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#17243A] bg-[#F7F6F2] hover:bg-[#EAE8E0] border border-[#D4D1C7] rounded-lg transition-colors whitespace-nowrap"
                >
                  Retry Upload ({pendingRetryFiles.length})
                </button>
              )}

              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg cursor-pointer transition-colors whitespace-nowrap">
                <FileUp className="w-4 h-4" />
                <span>{uploading ? 'Screening...' : 'Upload PDF / DOCX'}</span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt"
                  disabled={uploading}
                  onChange={handleBatchUpload}
                  className="hidden"
                />
              </label>
            </div>
          ) : (
            <button
              onClick={() => onNavigate('post-job')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#17243A] rounded-lg whitespace-nowrap"
            >
              Create Job First
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#7A8491] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or skill..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
          />
        </div>

        <select
          value={selectedJobId}
          onChange={(e) => setSelectedJobId(e.target.value)}
          className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
        >
          <option value="all">All Job Postings</option>
          {jobsList.map((j) => (
            <option key={j.id} value={j.id}>
              {j.jobCode} — {j.title}
            </option>
          ))}
        </select>

        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
        >
          <option value="all">All Stages</option>
          <option value="new">New Applicant</option>
          <option value="screening">AI Screened</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="interview">Interview Scheduled</option>
          <option value="offer">Offer Extended</option>
          <option value="rejected">Not Selected</option>
        </select>

        <select
          value={minScore}
          onChange={(e) => setMinScore(Number(e.target.value))}
          className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
        >
          <option value={0}>Any Match Score</option>
          <option value={80}>80%+ Match (Strong Fit)</option>
          <option value={65}>65%+ Match</option>
          <option value={50}>50%+ Match</option>
        </select>

        <select
          value={sortOrder}
          onChange={(e) =>
            setSortOrder(e.target.value as 'score_desc' | 'score_asc' | 'newest')
          }
          className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
        >
          <option value="score_desc">Sort: Highest Match %</option>
          <option value="score_asc">Sort: Lowest Match %</option>
          <option value="newest">Sort: Most Recent</option>
        </select>
      </div>

      {/* Ranked Applicants Table */}
      {loading ? (
        <LoadingRows count={4} />
      ) : apps.length === 0 ? (
        <EmptyState
          title="No matching applicants found"
          description="Adjust your filters or upload candidate resumes above to run automated AI qualification screening."
        />
      ) : (
        <div className="bg-white border border-[#E4E2DA] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E2DA] text-xs font-semibold text-[#7A8491]">
                <th className="py-3.5 px-5">Candidate</th>
                <th className="py-3.5 px-4">Target Role</th>
                <th className="py-3.5 px-4">Match Score</th>
                <th className="py-3.5 px-4">Matched Skills</th>
                <th className="py-3.5 px-4">Stage</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E2DA] text-sm">
              {apps.map((item) => (
                <tr
                  key={item.application.id}
                  className="hover:bg-[#F7F6F2]/60 transition-colors"
                >
                  <td className="py-4 px-5">
                    <p className="font-semibold text-[#17243A]">
                      {item.candidate?.fullName}
                    </p>
                    <p className="text-xs text-[#7A8491]">
                      {item.candidate?.email} · {item.candidate?.yearsExperience ?? 0} yrs
                    </p>
                  </td>
                  <td className="py-4 px-4">
                    <p className="font-medium text-[#263238]">{item.job.title}</p>
                    <p className="font-mono text-xs text-[#7A8491]">
                      {item.job.jobCode}
                    </p>
                  </td>
                  <td className="py-4 px-4">
                    <MatchScoreDisplay score={item.analysis?.matchScore} />
                  </td>
                  <td className="py-4 px-4 max-w-xs">
                    <p className="text-xs text-[#263238] truncate">
                      {(item.analysis?.matchedSkills || []).slice(0, 4).join(', ') || '—'}
                    </p>
                    {item.analysis && item.analysis.missingSkills.length > 0 && (
                      <p className="text-[11px] text-[#B45309] truncate mt-0.5">
                        Missing: {item.analysis.missingSkills.slice(0, 2).join(', ')}
                      </p>
                    )}
                  </td>
                  <td className="py-4 px-4">
                    <select
                      value={item.application.stage}
                      onChange={(e) =>
                        handleStageUpdate(item.application.id, e.target.value)
                      }
                      className="px-2.5 py-1 text-xs font-medium border border-[#D4D1C7] rounded-md bg-white"
                    >
                      <option value="new">New</option>
                      <option value="screening">AI Screened</option>
                      <option value="shortlisted">Shortlisted</option>
                      <option value="interview">Interview</option>
                      <option value="offer">Offer</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </td>
                  <td className="py-4 px-5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => setPreviewResumeId(item.resume.id)}
                        className="p-1.5 text-[#526783] hover:text-[#17243A] rounded-lg hover:bg-[#F7F6F2]"
                        title="Preview Resume"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          downloadResumeFile(item.resume.id, item.resume.fileName)
                        }
                        className="p-1.5 text-[#526783] hover:text-[#17243A] rounded-lg hover:bg-[#F7F6F2]"
                        title="Download Resume"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setScheduleApp(item)}
                        className="p-1.5 text-[#526783] hover:text-[#17243A] rounded-lg hover:bg-[#F7F6F2]"
                        title="Schedule Interview"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                      {!item.analysis ? (
                        <button
                          disabled={screeningAppId === item.application.id}
                          onClick={() => handleRunScreening(item.application.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4E9A91] hover:bg-[#3f827a] rounded-lg whitespace-nowrap disabled:opacity-50"
                        >
                          {screeningAppId === item.application.id
                            ? 'Screening...'
                            : 'Screen with AI'}
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            onNavigate('match-analysis', {
                              applicationId: item.application.id,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg whitespace-nowrap"
                        >
                          Analysis
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ResumePreviewModal
        resumeId={previewResumeId}
        onClose={() => setPreviewResumeId(null)}
      />

      {scheduleApp && (
        <div className="fixed inset-0 z-50 bg-[#17243A]/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleScheduleInterview}
            className="bg-white border border-[#E4E2DA] rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-[#17243A]">
              Schedule Interview — {scheduleApp.candidate?.fullName}
            </h3>
            <div>
              <label className="block text-xs font-medium mb-1">Date & Time</label>
              <input
                type="datetime-local"
                required
                value={interviewAt}
                onChange={(e) => setInterviewAt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Format</label>
              <select
                value={interviewType}
                onChange={(e) => setInterviewType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg bg-white"
              >
                <option>Video</option>
                <option>Technical</option>
                <option>Onsite</option>
                <option>Final</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Meeting Link or Address
              </label>
              <input
                type="text"
                required
                value={interviewLocation}
                onChange={(e) => setInterviewLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setScheduleApp(null)}
                className="px-4 py-2 text-sm text-[#526783]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-semibold text-white bg-[#17243A] rounded-lg"
              >
                Send Interview Invite
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const RecruitmentAnalyticsView: React.FC = () => {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<AnalyticsData>('/api/recruiter/analytics')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingRows count={4} />;
  if (error) return <ErrorBanner message={error} />;
  if (!data) return null;

  const maxStage = Math.max(1, ...data.stageCounts.map((s) => s.count));
  const maxBucket = Math.max(1, ...data.scoreBuckets.map((b) => b.count));

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs text-[#7A8491]">Total Applicants</p>
          <p className="font-mono text-2xl font-bold text-[#17243A] mt-1.5 tabular-nums">
            {data.summary.totalApplicants}
          </p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs text-[#7A8491]">Avg Match Score</p>
          <p className="font-mono text-2xl font-bold text-[#4E9A91] mt-1.5 tabular-nums">
            {data.summary.avgMatchScore}%
          </p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs text-[#7A8491]">Shortlist Rate</p>
          <p className="font-mono text-2xl font-bold text-[#15803D] mt-1.5 tabular-nums">
            {data.summary.shortlistedRate}%
          </p>
        </div>
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-5">
          <p className="text-xs text-[#7A8491]">Interviews Scheduled</p>
          <p className="font-mono text-2xl font-bold text-[#17243A] mt-1.5 tabular-nums">
            {data.summary.interviewsScheduled}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Stage Funnel */}
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#17243A]">
            Pipeline Stage Funnel
          </h3>
          <div className="space-y-3">
            {data.stageCounts.map((row) => (
              <div key={row.stage} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="capitalize font-medium text-[#263238]">
                    {row.stage}
                  </span>
                  <span className="font-mono tabular-nums text-[#526783]">
                    {row.count}
                  </span>
                </div>
                <div className="h-2.5 bg-[#F7F6F2] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#17243A] rounded-full"
                    style={{ width: `${(row.count / maxStage) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Score Distribution */}
        <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#17243A]">
            Match Score Distribution
          </h3>
          <div className="space-y-3">
            {data.scoreBuckets.map((bucket) => (
              <div key={bucket.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-mono font-medium text-[#263238]">
                    {bucket.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#526783]">
                    {bucket.count} candidates
                  </span>
                </div>
                <div className="h-2.5 bg-[#F7F6F2] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#4E9A91] rounded-full"
                    style={{ width: `${(bucket.count / maxBucket) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Per-Job Table */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl overflow-x-auto">
        <div className="px-6 py-4 border-b border-[#E4E2DA]">
          <h3 className="text-base font-semibold text-[#17243A]">
            Role-by-Role Performance
          </h3>
        </div>
        {data.perJobStats.length === 0 ? (
          <p className="p-6 text-sm text-[#7A8491]">No job postings to analyze yet.</p>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E4E2DA] text-xs font-semibold text-[#7A8491]">
                <th className="py-3 px-6">Job Code</th>
                <th className="py-3 px-4">Role Title</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Applicants</th>
                <th className="py-3 px-4 text-right">Avg Match</th>
                <th className="py-3 px-6 text-right">Shortlisted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E2DA]">
              {data.perJobStats.map((row) => (
                <tr key={row.jobId}>
                  <td className="py-3.5 px-6 font-mono text-xs text-[#526783]">
                    {row.jobCode}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-[#17243A]">
                    {row.title}
                  </td>
                  <td className="py-3.5 px-4 capitalize text-xs text-[#526783]">
                    {row.status}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {row.applicants}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#4E9A91] font-semibold">
                    {row.avgScore}%
                  </td>
                  <td className="py-3.5 px-6 text-right font-mono tabular-nums">
                    {row.shortlisted}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
