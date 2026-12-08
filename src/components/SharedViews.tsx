import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { apiFetch, downloadResumeFile } from '../lib/api.ts';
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
  AppView,
  ApplicationRecord,
  Job,
  NotificationItem,
  ResumeItem,
} from '../types.ts';

interface SharedViewProps {
  onNavigate: (
    view: AppView,
    opts?: {
      jobId?: number;
      applicationId?: number;
      authMode?: 'signin' | 'signup';
    }
  ) => void;
}

export const JobDetailsView: React.FC<
  SharedViewProps & { jobId: number | null }
> = ({ jobId, onNavigate }) => {
  const { user, refreshSession } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [resumesList, setResumesList] = useState<ResumeItem[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<string>('');
  const [coverLetter, setCoverLetter] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [applying, setApplying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [successAppId, setSuccessAppId] = useState<number | null>(null);

  const loadDetail = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ job: Job }>(`/api/jobs/${jobId}`);
      setJob(res.job);
      if (res.job.myApplicationId) {
        setSuccessAppId(res.job.myApplicationId);
      }
      if (user?.role === 'candidate') {
        const rRes = await apiFetch<{ resumes: ResumeItem[] }>('/api/resumes');
        setResumesList(rRes.resumes);
        if (rRes.resumes.length > 0) {
          const primary = rRes.resumes.find((r) => r.isPrimary) || rRes.resumes[0];
          setSelectedResumeId(String(primary.id));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load job.');
    } finally {
      setLoading(false);
    }
  }, [jobId, user?.role]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleInlineUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setError(null);
    setWarning(null);
    try {
      const fd = new FormData();
      fd.append('files', file);
      const res = await apiFetch<{ uploaded: ResumeItem[]; warning?: string }>(
        '/api/resumes/upload',
        { method: 'POST', body: fd }
      );
      if (res.warning) {
        setWarning(res.warning);
      }
      if (res.uploaded.length > 0) {
        const rRes = await apiFetch<{ resumes: ResumeItem[] }>('/api/resumes');
        setResumesList(rRes.resumes);
        setSelectedResumeId(String(res.uploaded[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resume upload failed.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job) return;
    setApplying(true);
    setError(null);
    setWarning(null);
    try {
      const res = await apiFetch<{
        application: { id: number };
        warning?: string;
      }>(`/api/jobs/${job.id}/apply`, {
        method: 'POST',
        body: JSON.stringify({
          resumeId: selectedResumeId ? Number(selectedResumeId) : undefined,
          coverLetter,
        }),
      });
      if (res.warning) {
        setWarning(res.warning);
      }
      setSuccessAppId(res.application.id);
      await refreshSession();
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed.');
    } finally {
      setApplying(false);
    }
  };

  const handleToggleSave = async () => {
    if (!job) return;
    if (!user) {
      onNavigate('auth', { authMode: 'signup' });
      return;
    }
    try {
      await apiFetch(`/api/candidate/saved-jobs/${job.id}`, { method: 'POST' });
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update bookmark.');
    }
  };

  if (loading) return <LoadingRows count={4} />;
  if (!job) return <ErrorBanner message={error || 'Job not found.'} />;

  return (
    <div className="space-y-6">
      <button
        onClick={() => onNavigate('find-jobs')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#526783] hover:text-[#17243A]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Job Board</span>
      </button>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {warning && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-4 py-3 rounded-lg text-sm">
          {warning}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Full Specification */}
        <div className="lg:col-span-8 bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs text-[#7A8491]">
                {job.company?.name} · {job.department} ·{' '}
                <span className="font-mono">{job.jobCode}</span>
              </p>
              <h2 className="text-2xl font-bold text-[#17243A] mt-1">
                {job.title}
              </h2>
              <p className="text-sm text-[#526783] mt-2">
                {job.location} · {job.workMode} · {job.employmentType} ·{' '}
                <span className="font-mono tabular-nums font-medium text-[#17243A]">
                  {formatSalaryRange(
                    job.salaryMin,
                    job.salaryMax,
                    job.salaryCurrency
                  )}
                </span>
              </p>
            </div>

            {user?.role === 'candidate' && (
              <button
                onClick={handleToggleSave}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border rounded-lg transition-colors ${
                  job.isSaved
                    ? 'border-[#4E9A91] text-[#4E9A91] bg-[#F7F6F2]'
                    : 'border-[#D4D1C7] text-[#526783] hover:text-[#17243A]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{job.isSaved ? 'Saved' : 'Save Role'}</span>
              </button>
            )}
          </div>

          <div className="pt-5 border-t border-[#E4E2DA] space-y-3">
            <h3 className="text-sm font-semibold text-[#17243A]">
              Role Description
            </h3>
            <p className="text-sm text-[#263238] leading-relaxed whitespace-pre-line">
              {job.description}
            </p>
          </div>

          <div className="pt-5 border-t border-[#E4E2DA] grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <h4 className="text-xs font-semibold text-[#7A8491] mb-2">
                Required Qualifications (45% Weight)
              </h4>
              <ul className="space-y-1.5 text-sm text-[#17243A]">
                {job.requiredSkills.map((sk) => (
                  <li key={sk} className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#4E9A91] shrink-0" />
                    <span>{sk}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-[#7A8491] mb-2">
                Preferred Qualifications (20% Weight)
              </h4>
              <ul className="space-y-1.5 text-sm text-[#526783]">
                {job.preferredSkills.length > 0 ? (
                  job.preferredSkills.map((sk) => (
                    <li key={sk} className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#526783]" />
                      <span>{sk}</span>
                    </li>
                  ))
                ) : (
                  <li>Complementary domain depth evaluated</li>
                )}
              </ul>
            </div>
          </div>

          <div className="pt-5 border-t border-[#E4E2DA] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-[#7A8491]">Minimum Experience</p>
              <p className="font-mono font-semibold text-[#17243A] mt-0.5 tabular-nums">
                {job.minExperienceYears}+ years
              </p>
            </div>
            <div>
              <p className="text-xs text-[#7A8491]">Education Requirement</p>
              <p className="font-medium text-[#17243A] mt-0.5">
                {job.educationRequirement}
              </p>
            </div>
          </div>

          {job.company && (
            <div className="pt-5 border-t border-[#E4E2DA]">
              <h4 className="text-sm font-semibold text-[#17243A]">
                About {job.company.name}
              </h4>
              <p className="text-xs text-[#7A8491] mt-0.5">
                {job.company.industry} · {job.company.size} ·{' '}
                {job.company.headquarters}
              </p>
              <p className="text-sm text-[#526783] mt-2 leading-relaxed">
                {job.company.description}
              </p>
            </div>
          )}
        </div>

        {/* Right: Apply / Action Panel */}
        <div className="lg:col-span-4 bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-5">
          {!user ? (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-[#17243A]">
                Apply with AI Compatibility Feedback
              </h3>
              <p className="text-xs text-[#526783] leading-relaxed">
                Create a free candidate account to upload your PDF or DOCX resume, apply directly, and inspect your transparent match score and improvement suggestions.
              </p>
              <button
                onClick={() => onNavigate('auth', { authMode: 'signup' })}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg"
              >
                Create Candidate Account
              </button>
              <button
                onClick={() => onNavigate('auth', { authMode: 'signin' })}
                className="w-full py-2 px-4 text-xs font-medium text-[#526783] border border-[#D4D1C7] rounded-lg hover:text-[#17243A]"
              >
                Already registered? Sign In
              </button>
            </div>
          ) : user.role === 'recruiter' ? (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-[#17243A]">
                Recruiter Quick Actions
              </h3>
              <p className="text-xs text-[#526783] leading-relaxed">
                Screen applicants or batch-upload resumes under this role in the AI Screening Board.
              </p>
              <button
                onClick={() => onNavigate('recruiter-screening')}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] rounded-lg"
              >
                Open Screening Board
              </button>
            </div>
          ) : successAppId || job.hasApplied ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[#15803D]">
                <CheckCircle2 className="w-5 h-5" />
                <h3 className="text-base font-bold">Application Submitted</h3>
              </div>
              <p className="text-xs text-[#526783] leading-relaxed">
                Your resume has been screened against this role. View your detailed match score breakdown and tailored skill recommendations.
              </p>
              {successAppId && (
                <button
                  onClick={() =>
                    onNavigate('match-analysis', { applicationId: successAppId })
                  }
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] rounded-lg"
                >
                  View Match Analysis Report
                </button>
              )}
              <button
                onClick={() => onNavigate('candidate-applications')}
                className="w-full py-2 px-4 text-xs font-medium text-[#526783] border border-[#D4D1C7] rounded-lg"
              >
                Go to My Applications
              </button>
            </div>
          ) : (
            <form onSubmit={handleApply} className="space-y-4">
              <h3 className="text-base font-bold text-[#17243A]">
                Submit Application
              </h3>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#263238]">
                    Select Resume
                  </label>
                  <label className="text-xs font-semibold text-[#4E9A91] cursor-pointer hover:underline">
                    {uploadingFile ? 'Uploading...' : '+ Upload New'}
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt"
                      disabled={uploadingFile}
                      onChange={handleInlineUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {resumesList.length > 0 ? (
                  <select
                    value={selectedResumeId}
                    onChange={(e) => setSelectedResumeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
                  >
                    {resumesList.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} {r.isPrimary ? '(Primary)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 rounded-lg">
                    Upload a PDF or DOCX resume above to apply.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#263238] mb-1.5">
                  Brief Cover Note (optional)
                </label>
                <textarea
                  rows={4}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Highlight key accomplishments relevant to this role..."
                  className="w-full px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={applying || resumesList.length === 0}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg disabled:opacity-50"
              >
                {applying ? 'Analyzing & Submitting...' : 'Submit & Screen Resume'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export const ResumeManagerView: React.FC<SharedViewProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [resumesList, setResumesList] = useState<ResumeItem[]>([]);
  const [recruiterJobs, setRecruiterJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [filterJobId, setFilterJobId] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [pendingRetryFiles, setPendingRetryFiles] = useState<File[] | null>(null);
  const [replacingId, setReplacingId] = useState<number | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ resumes: ResumeItem[] }>('/api/resumes');
      setResumesList(res.resumes);
      if (user?.role === 'recruiter') {
        const jRes = await apiFetch<{ jobs: Job[] }>('/api/recruiter/jobs');
        setRecruiterJobs(jRes.jobs);
        if (jRes.jobs.length > 0) {
          setSelectedJobId((prev) => prev || String(jRes.jobs[0].id));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resumes.');
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const performUpload = async (filesToUpload: File[]) => {
    if (filesToUpload.length === 0) return;

    if (user?.role === 'recruiter' && !selectedJobId) {
      setError('Select a target job posting first.');
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);
    setWarning(null);
    try {
      const fd = new FormData();
      if (user?.role === 'recruiter') {
        fd.append('jobId', selectedJobId);
      }
      for (const f of filesToUpload) {
        fd.append('files', f);
      }
      const res = await apiFetch<{ uploaded: unknown[]; warning?: string }>(
        '/api/resumes/upload',
        {
          method: 'POST',
          body: fd,
        }
      );
      setPendingRetryFiles(null);
      if (res.warning) {
        setWarning(res.warning);
      } else {
        setNotice(
          user?.role === 'recruiter'
            ? `Uploaded and AI-screened ${res.uploaded.length} resume(s) under the selected job.`
            : `Uploaded and parsed ${res.uploaded.length} resume(s).`
        );
      }
      await loadData();
    } catch (err) {
      setPendingRetryFiles(filesToUpload);
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    await performUpload(files);
  };

  const handleReplaceFile = async (
    resumeId: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReplacingId(resumeId);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch<{ reanalyzedCount: number }>(
        `/api/resumes/${resumeId}`,
        { method: 'PUT', body: fd }
      );
      setNotice(
        res.reanalyzedCount > 0
          ? `Resume replaced and ${res.reanalyzedCount} active application(s) re-analyzed.`
          : 'Resume updated and re-parsed.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Replace failed.');
    } finally {
      setReplacingId(null);
      e.target.value = '';
    }
  };

  const handleSetPrimary = async (resumeId: number) => {
    try {
      await apiFetch(`/api/resumes/${resumeId}`, {
        method: 'PUT',
        body: JSON.stringify({ isPrimary: true }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (resumeId: number) => {
    try {
      await apiFetch(`/api/resumes/${resumeId}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const displayedResumes =
    user?.role === 'recruiter' && filterJobId !== 'all'
      ? resumesList.filter((r) => String(r.jobId) === filterJobId)
      : resumesList;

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

      {/* Upload Box */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#17243A]">
            {user?.role === 'recruiter'
              ? 'Job-Organized Resume Repository'
              : 'Your Resume Library (PDF / DOCX)'}
          </h2>
          <p className="text-xs text-[#7A8491] mt-1">
            {user?.role === 'recruiter'
              ? 'Every resume is securely stored and indexed under its corresponding job description.'
              : 'Upload, preview, or replace your resumes. Updating a resume automatically refreshes active AI match analyses.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {user?.role === 'recruiter' && recruiterJobs.length > 0 && (
            <select
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white max-w-xs"
            >
              {recruiterJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  Upload to: {j.jobCode} — {j.title}
                </option>
              ))}
            </select>
          )}

          {pendingRetryFiles && !uploading && (
            <button
              type="button"
              onClick={() => performUpload(pendingRetryFiles)}
              className="px-3.5 py-2 text-xs font-semibold text-[#17243A] bg-[#F7F6F2] hover:bg-[#EAE8E0] border border-[#D4D1C7] rounded-lg whitespace-nowrap"
            >
              Retry Upload ({pendingRetryFiles.length})
            </button>
          )}

          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg cursor-pointer whitespace-nowrap">
            <FileUp className="w-4 h-4" />
            <span>{uploading ? 'Processing...' : 'Upload PDF / DOCX'}</span>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.txt"
              disabled={uploading}
              onChange={handleUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {user?.role === 'recruiter' && recruiterJobs.length > 0 && (
        <div className="flex items-center justify-between gap-4">
          <select
            value={filterJobId}
            onChange={(e) => setFilterJobId(e.target.value)}
            className="px-3.5 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
          >
            <option value="all">Filter by Job: All Roles ({resumesList.length})</option>
            {recruiterJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.jobCode} — {j.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <LoadingRows count={4} />
      ) : displayedResumes.length === 0 ? (
        <EmptyState
          title="No resumes stored yet"
          description="Upload a PDF or DOCX resume above to extract structured qualifications and preview the document."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {displayedResumes.map((r) => (
            <div
              key={r.id}
              className="bg-white border border-[#E4E2DA] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#17243A] truncate">
                    {r.candidateName ? `${r.candidateName} — ` : ''}
                    {r.fileName}
                  </h3>
                  {r.isPrimary && user?.role === 'candidate' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4E9A91]">
                      <Star className="w-3.5 h-3.5" />
                      Primary
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#7A8491]">
                  {(r.fileSize / 1024).toFixed(1)} KB · Uploaded{' '}
                  {formatDateShort(r.createdAt)}
                  {r.jobTitle ? ` · ${r.jobCode} (${r.jobTitle})` : ''}
                </p>
                {r.parsedProfile && (
                  <p className="text-xs text-[#526783] truncate">
                    {r.parsedProfile.totalExperienceYears} yrs exp · Skills:{' '}
                    {r.parsedProfile.skills.slice(0, 6).join(', ') || 'Extracted'}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {typeof r.matchScore === 'number' && (
                  <MatchScoreDisplay score={r.matchScore} />
                )}

                <button
                  onClick={() => setPreviewId(r.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#17243A] border border-[#D4D1C7] rounded-lg hover:bg-[#F7F6F2]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>

                <button
                  onClick={() => downloadResumeFile(r.id, r.fileName)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#17243A] border border-[#D4D1C7] rounded-lg hover:bg-[#F7F6F2]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>

                {user?.role === 'candidate' && (
                  <>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#526783] border border-[#D4D1C7] rounded-lg hover:text-[#17243A] cursor-pointer">
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {replacingId === r.id ? 'Updating...' : 'Replace File'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.docx,.txt"
                        disabled={replacingId === r.id}
                        onChange={(e) => handleReplaceFile(r.id, e)}
                        className="hidden"
                      />
                    </label>
                    {!r.isPrimary && (
                      <button
                        onClick={() => handleSetPrimary(r.id)}
                        className="px-3 py-1.5 text-xs font-medium text-[#4E9A91] border border-[#D4D1C7] rounded-lg hover:border-[#4E9A91]"
                      >
                        Set Primary
                      </button>
                    )}
                  </>
                )}

                {r.applicationId && (
                  <button
                    onClick={() =>
                      onNavigate('match-analysis', {
                        applicationId: r.applicationId,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#17243A] rounded-lg"
                  >
                    Match Analysis
                  </button>
                )}

                <button
                  onClick={() => handleDelete(r.id)}
                  className="p-1.5 text-[#B91C1C] border border-[#E4E2DA] rounded-lg hover:bg-[#FEF2F2]"
                  title="Delete resume"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ResumePreviewModal
        resumeId={previewId}
        onClose={() => setPreviewId(null)}
      />
    </div>
  );
};

export const CandidateMatchAnalysisView: React.FC<
  SharedViewProps & { applicationId: number | null }
> = ({ applicationId, onNavigate }) => {
  const { user } = useAuth();
  const [record, setRecord] = useState<ApplicationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [interviewAt, setInterviewAt] = useState('');
  const [interviewType, setInterviewType] = useState('Video');
  const [interviewLocation, setInterviewLocation] = useState('Video Link');
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAnalysis = useCallback(async () => {
    if (!applicationId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ApplicationRecord>(
        `/api/applications/${applicationId}`
      );
      setRecord(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analysis.');
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    loadAnalysis();
  }, [loadAnalysis]);

  const handleReanalyze = async () => {
    if (!applicationId) return;
    setReanalyzing(true);
    setError(null);
    setNotice(null);
    try {
      const endpoint =
        user?.role === 'recruiter'
          ? `/api/recruiter/applications/${applicationId}/reanalyze`
          : `/api/candidate/applications/${applicationId}/analyze`;
      await apiFetch(endpoint, {
        method: 'POST',
      });
      setNotice('AI qualification screening generated.');
      await loadAnalysis();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-analysis failed.');
    } finally {
      setReanalyzing(false);
    }
  };

  const handleStageChange = async (stage: string) => {
    if (!applicationId) return;
    try {
      await apiFetch(`/api/recruiter/applications/${applicationId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      setNotice(`Application moved to "${stage}".`);
      await loadAnalysis();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stage update failed.');
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationId) return;
    try {
      await apiFetch(`/api/recruiter/applications/${applicationId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: 'interview',
          interviewAt,
          interviewType,
          interviewLocation,
        }),
      });
      setNotice('Interview scheduled and candidate notified.');
      await loadAnalysis();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule.');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationId || !noteText.trim()) return;
    setSavingNote(true);
    try {
      await apiFetch(`/api/recruiter/applications/${applicationId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note: noteText }),
      });
      setNoteText('');
      await loadAnalysis();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setSavingNote(false);
    }
  };

  if (loading) return <LoadingRows count={5} />;
  if (!record) return <ErrorBanner message={error || 'Analysis unavailable.'} />;

  const { application, job, candidate, resume, analysis, notes } = record;
  const breakdown = analysis?.scoreBreakdown;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          onClick={() =>
            onNavigate(
              user?.role === 'recruiter'
                ? 'recruiter-screening'
                : 'candidate-applications'
            )
          }
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#526783] hover:text-[#17243A]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>
            {user?.role === 'recruiter'
              ? 'Back to Screening Board'
              : 'Back to My Applications'}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setPreviewId(resume.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#17243A] bg-white border border-[#D4D1C7] rounded-lg hover:bg-[#F7F6F2]"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Resume</span>
          </button>
          <button
            onClick={() => downloadResumeFile(resume.id, resume.fileName)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#17243A] bg-white border border-[#D4D1C7] rounded-lg hover:bg-[#F7F6F2]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
          {(user?.role === 'recruiter' || (user?.role === 'candidate' && !analysis)) && (
            <button
              disabled={reanalyzing}
              onClick={handleReanalyze}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#17243A] rounded-lg disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {reanalyzing
                  ? 'Screening...'
                  : user?.role === 'recruiter'
                  ? 'Re-run AI Analysis'
                  : 'Generate AI Match Report'}
              </span>
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {notice && (
        <div className="bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
          {notice}
        </div>
      )}

      {/* Header Card */}
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-xs text-[#7A8491]">
            {job.title} · <span className="font-mono">{job.jobCode}</span>
          </p>
          <h2 className="text-2xl font-bold text-[#17243A]">
            {candidate?.fullName}
          </h2>
          <p className="text-xs text-[#526783]">
            {candidate?.email} · {candidate?.location || 'Location not listed'} ·{' '}
            <span className="font-mono tabular-nums">
              {analysis?.experienceComparison.actualYears ??
                candidate?.yearsExperience ??
                0}{' '}
              years experience
            </span>
          </p>
          <div className="pt-2">
            <StageIndicator stage={application.stage} />
          </div>
        </div>

        <MatchScoreDisplay score={analysis?.matchScore} size="lg" />
      </div>

      {!analysis && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] px-5 py-4 rounded-xl text-sm">
          This resume has been saved, and its AI qualification analysis is still pending.{' '}
          {user?.role === 'recruiter'
            ? 'Click "Re-run AI Analysis" above to generate the full score breakdown.'
            : 'Click "Generate AI Match Report" above to run compatibility screening.'}
        </div>
      )}

      {analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: Transparent Breakdown & Feedback */}
          <div className="lg:col-span-8 space-y-6">
            {/* Transparent Score Formula Breakdown */}
            <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#17243A] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#4E9A91]" />
                  <span>Transparent Score Breakdown</span>
                </h3>
                <span className="font-mono text-xs text-[#526783] tabular-nums">
                  {breakdown?.formulaSummary}
                </span>
              </div>

              {breakdown && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    {
                      label: 'Required Skills (45% weight)',
                      score: breakdown.requiredSkillsScore,
                      color: '#17243A',
                    },
                    {
                      label: 'Preferred Skills (20% weight)',
                      score: breakdown.preferredSkillsScore,
                      color: '#4E9A91',
                    },
                    {
                      label: 'Relevant Experience (25% weight)',
                      score: breakdown.experienceScore,
                      color: '#526783',
                    },
                    {
                      label: 'Education & Credentials (10% weight)',
                      score: breakdown.educationScore,
                      color: '#4E9A91',
                    },
                  ].map((dim) => (
                    <div key={dim.label} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#263238]">
                          {dim.label}
                        </span>
                        <span className="font-mono font-semibold text-[#17243A] tabular-nums">
                          {dim.score}%
                        </span>
                      </div>
                      <div className="h-2 bg-[#F7F6F2] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${dim.score}%`,
                            backgroundColor: dim.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-[#E4E2DA]">
                <h4 className="text-xs font-semibold text-[#7A8491] mb-1.5">
                  Suitability Explanation
                </h4>
                <p className="text-sm text-[#263238] leading-relaxed">
                  {analysis.suitabilityExplanation}
                </p>
              </div>
            </div>

            {/* Skill & Experience Matrix */}
            <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-5">
              <h3 className="text-base font-semibold text-[#17243A]">
                Skills & Experience Comparison
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-sm">
                <div>
                  <p className="text-xs font-semibold text-[#15803D] mb-2">
                    Matched Skills ({analysis.matchedSkills.length})
                  </p>
                  <p className="text-xs text-[#263238] leading-relaxed">
                    {analysis.matchedSkills.join(' · ') || 'None matched'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#B45309] mb-2">
                    Missing / Unverified ({analysis.missingSkills.length})
                  </p>
                  <p className="text-xs text-[#263238] leading-relaxed">
                    {analysis.missingSkills.join(' · ') || 'No gaps identified'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#526783] mb-2">
                    Additional Relevant Skills ({analysis.additionalSkills.length})
                  </p>
                  <p className="text-xs text-[#263238] leading-relaxed">
                    {analysis.additionalSkills.join(' · ') || '—'}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E4E2DA] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#7A8491]">Experience Alignment</p>
                  <p className="text-sm text-[#263238] mt-0.5">
                    {analysis.experienceComparison.assessment}
                  </p>
                </div>
                <div className="flex items-center gap-6 font-mono text-xs shrink-0 tabular-nums">
                  <div>
                    <span className="text-[#7A8491]">Required: </span>
                    <span className="font-semibold text-[#17243A]">
                      {analysis.experienceComparison.requiredYears} yrs
                    </span>
                  </div>
                  <div>
                    <span className="text-[#7A8491]">Actual: </span>
                    <span className="font-semibold text-[#4E9A91]">
                      {analysis.experienceComparison.actualYears} yrs
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Strengths, Gaps, and Candidate Improvements */}
            <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-sm font-semibold text-[#17243A] mb-2.5">
                    Key Strengths
                  </h4>
                  <ul className="space-y-2 text-xs text-[#263238] leading-relaxed">
                    {analysis.strengths.map((st, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] mt-0.5 shrink-0" />
                        <span>{st}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-[#17243A] mb-2.5">
                    Gaps & Considerations
                  </h4>
                  <ul className="space-y-2 text-xs text-[#263238] leading-relaxed">
                    {analysis.weaknesses.map((wk, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#B45309] mt-1.5 shrink-0" />
                        <span>{wk}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E4E2DA]">
                <h4 className="text-sm font-semibold text-[#17243A] mb-2">
                  Recommended Improvements for Higher Compatibility
                </h4>
                <ul className="space-y-1.5 text-xs text-[#526783] leading-relaxed">
                  {analysis.candidateImprovements.map((imp, idx) => (
                    <li key={idx}>
                      {idx + 1}. {imp}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Extracted Work History & Education */}
            <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-[#17243A]">
                Extracted Resume Qualifications
              </h3>
              {analysis.extractedResumeData.workHistory?.length > 0 && (
                <div className="space-y-3">
                  {analysis.extractedResumeData.workHistory.map((wh, idx) => (
                    <div
                      key={idx}
                      className="pb-3 border-b border-[#E4E2DA] last:border-0 last:pb-0"
                    >
                      <p className="text-sm font-semibold text-[#17243A]">
                        {wh.title}
                        {wh.company ? ` — ${wh.company}` : ''}
                      </p>
                      <p className="text-xs text-[#7A8491] font-mono">
                        {wh.duration}
                      </p>
                      {wh.highlights?.length > 0 && (
                        <p className="text-xs text-[#526783] mt-1 leading-relaxed">
                          {wh.highlights.join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {analysis.extractedResumeData.certifications?.length > 0 && (
                <p className="text-xs text-[#526783]">
                  <strong className="text-[#17243A]">Certifications:</strong>{' '}
                  {analysis.extractedResumeData.certifications.join(', ')}
                </p>
              )}
            </div>

            {/* Fairness Notice */}
            <div className="flex items-start gap-3 bg-[#F7F6F2] border border-[#E4E2DA] rounded-xl p-4 text-xs text-[#526783]">
              <Scale className="w-4 h-4 text-[#4E9A91] mt-0.5 shrink-0" />
              <p className="leading-relaxed">
                Fairness & Human Oversight: Screening scores evaluate strictly job-related qualifications (skills, work experience, education, and certifications) and never use protected personal characteristics. Scores serve as transparent decision support for human hiring teams.
              </p>
            </div>
          </div>

          {/* Right 4 cols: Recruiter Actions OR Candidate Interview Status */}
          <div className="lg:col-span-4 space-y-6">
            {user?.role === 'recruiter' ? (
              <>
                <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4">
                  <h3 className="text-sm font-semibold text-[#17243A]">
                    Pipeline Stage
                  </h3>
                  <select
                    value={application.stage}
                    onChange={(e) => handleStageChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#D4D1C7] rounded-lg bg-white"
                  >
                    <option value="new">New Applicant</option>
                    <option value="screening">AI Screened</option>
                    <option value="shortlisted">Shortlisted</option>
                    <option value="interview">Interview Scheduled</option>
                    <option value="offer">Offer Extended</option>
                    <option value="rejected">Not Selected</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleStageChange('shortlisted')}
                      className="py-2 text-xs font-semibold text-[#15803D] bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg hover:opacity-90"
                    >
                      Shortlist
                    </button>
                    <button
                      onClick={() => handleStageChange('rejected')}
                      className="py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg hover:opacity-90"
                    >
                      Reject
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={handleScheduleInterview}
                  className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-3"
                >
                  <h3 className="text-sm font-semibold text-[#17243A] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#4E9A91]" />
                    <span>Schedule Interview</span>
                  </h3>
                  {application.interviewAt && (
                    <p className="text-xs text-[#4E9A91] font-mono">
                      Current: {new Date(application.interviewAt).toLocaleString()}
                    </p>
                  )}
                  <input
                    type="datetime-local"
                    required
                    value={interviewAt}
                    onChange={(e) => setInterviewAt(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg"
                  />
                  <select
                    value={interviewType}
                    onChange={(e) => setInterviewType(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg bg-white"
                  >
                    <option>Video</option>
                    <option>Technical</option>
                    <option>Onsite</option>
                    <option>Final</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={interviewLocation}
                    onChange={(e) => setInterviewLocation(e.target.value)}
                    placeholder="Meeting link or office"
                    className="w-full px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 text-xs font-semibold text-white bg-[#17243A] rounded-lg"
                  >
                    Schedule & Notify Candidate
                  </button>
                </form>

                <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4">
                  <h3 className="text-sm font-semibold text-[#17243A]">
                    Private Recruiter Notes
                  </h3>
                  <form onSubmit={handleAddNote} className="space-y-2">
                    <textarea
                      rows={3}
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add internal evaluation note..."
                      className="w-full px-3 py-2 text-xs border border-[#D4D1C7] rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={savingNote || !noteText.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#17243A] rounded-lg disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Save Note</span>
                    </button>
                  </form>

                  <div className="space-y-3 pt-2 border-t border-[#E4E2DA]">
                    {(notes || []).length === 0 ? (
                      <p className="text-xs text-[#7A8491]">No notes added yet.</p>
                    ) : (
                      notes!.map((n) => (
                        <div key={n.id} className="text-xs space-y-1">
                          <p className="text-[#263238] leading-relaxed">{n.note}</p>
                          <p className="text-[11px] text-[#7A8491]">
                            {n.authorName} · {formatDateShort(n.createdAt)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-[#17243A]">
                  Application Status
                </h3>
                <StageIndicator stage={application.stage} />
                {application.interviewAt ? (
                  <div className="pt-3 border-t border-[#E4E2DA] space-y-1 text-xs">
                    <p className="font-semibold text-[#17243A]">
                      {application.interviewType || 'Interview'} Scheduled
                    </p>
                    <p className="font-mono text-[#4E9A91]">
                      {new Date(application.interviewAt).toLocaleString()}
                    </p>
                    <p className="text-[#526783]">
                      {application.interviewLocation}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#7A8491] leading-relaxed">
                    You will receive a notification as soon as the hiring team updates your stage or schedules an interview.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ResumePreviewModal
        resumeId={previewId}
        onClose={() => setPreviewId(null)}
      />
    </div>
  );
};

export const NotificationsView: React.FC<SharedViewProps> = ({ onNavigate }) => {
  const { refreshSession } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>(
        '/api/notifications'
      );
      setItems(res.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAll = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadNotifications();
    await refreshSession();
  };

  const handleOpen = async (item: NotificationItem) => {
    if (!item.isRead) {
      await apiFetch(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
      await refreshSession();
    }
    if (item.linkView) {
      onNavigate(item.linkView as AppView);
    } else {
      await loadNotifications();
    }
  };

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="max-w-3xl space-y-5">
      <ErrorBanner message={error} />
      <div className="flex items-center justify-between">
        <p className="text-sm text-[#526783]">
          Activity updates for applications, screening results, and interviews.
        </p>
        {items.some((i) => !i.isRead) && (
          <button
            onClick={handleMarkAll}
            className="text-xs font-semibold text-[#4E9A91] hover:underline"
          >
            Mark all as read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="Notifications appear here when candidates apply, interviews are scheduled, or AI screening reports finish."
        />
      ) : (
        <div className="bg-white border border-[#E4E2DA] rounded-xl divide-y divide-[#E4E2DA]">
          {items.map((n) => (
            <button
              key={n.id}
              onClick={() => handleOpen(n)}
              className={`w-full text-left px-6 py-4 flex items-start justify-between gap-4 hover:bg-[#F7F6F2]/60 transition-colors ${
                !n.isRead ? 'bg-[#F7F6F2]/40' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    !n.isRead ? 'text-[#4E9A91]' : 'text-[#7A8491]'
                  }`}
                />
                <div>
                  <p className="text-sm font-semibold text-[#17243A]">{n.title}</p>
                  <p className="text-xs text-[#526783] mt-0.5 leading-relaxed">
                    {n.message}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-[#7A8491] shrink-0">
                {formatDateShort(n.createdAt)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const { user, refreshSession } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [location, setLocation] = useState(user?.location || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone,
          location,
          ...(newPassword ? { currentPassword, newPassword } : {}),
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setSavedMsg('Account settings saved.');
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-[#17243A]">Account & Security</h2>
          <p className="text-xs text-[#7A8491] mt-1">
            Signed in as {user?.email} ({user?.role})
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {savedMsg && (
          <div className="flex items-center gap-2 bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <form onSubmit={handleSaveAccount} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Phone (+91)</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Location (India)</label>
              <IndiaLocationSelect
                value={location}
                onChange={setLocation}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#E4E2DA] space-y-3">
            <p className="text-xs font-semibold text-[#17243A]">
              Update Password (optional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password (if set)"
                className="px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
              />
              <input
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ chars)"
                className="px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      </div>

      <div className="bg-white border border-[#E4E2DA] rounded-xl p-6 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#4E9A91] mt-0.5 shrink-0" />
        <div className="text-xs text-[#526783] leading-relaxed">
          <p className="font-semibold text-[#17243A]">
            Role-Based Access & Data Privacy
          </p>
          <p className="mt-1">
            Recruiters can only access resumes and analyses for job postings owned by their company. Candidates exclusively control their private profiles, resumes, and application feedback.
          </p>
        </div>
      </div>
    </div>
  );
};
