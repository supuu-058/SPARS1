import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Check,
  FileSearch,
  Scale,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { BrandLogo, formatSalaryRange } from './ui/Common.tsx';
import type { AppView, Job } from '../types.ts';

interface LandingPageProps {
  onNavigate: (view: AppView, opts?: { jobId?: number; authMode?: 'signin' | 'signup'; role?: 'recruiter' | 'candidate' }) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const [featuredJobs, setFeaturedJobs] = useState<Job[]>([]);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [recImgFailed, setRecImgFailed] = useState(false);
  const [candImgFailed, setCandImgFailed] = useState(false);

  useEffect(() => {
    apiFetch<{ jobs: Job[] }>('/api/jobs')
      .then((res) => setFeaturedJobs(res.jobs.slice(0, 4)))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#263238]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#F7F6F2]/95 backdrop-blur-sm border-b border-[#E4E2DA]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <button
            onClick={() => onNavigate('landing')}
            className="shrink-0"
            aria-label="SPARS home"
          >
            <BrandLogo showSubtitle />
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#526783]">
            <button
              onClick={() => onNavigate('find-jobs')}
              className="hover:text-[#17243A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Open Roles
            </button>
            <a
              href="#for-companies"
              className="hover:text-[#17243A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              For Companies
            </a>
            <a
              href="#for-candidates"
              className="hover:text-[#17243A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              For Candidates
            </a>
            <button
              onClick={() => onNavigate('auth', { authMode: 'signin' })}
              className="hover:text-[#17243A] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('auth', { authMode: 'signup' })}
              className="px-4 py-2 text-sm font-medium text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split Section */}
      <section className="max-w-7xl mx-auto px-6 pt-12 pb-14 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-sm font-medium text-[#4E9A91] mb-4">
                Transparent Qualification Screening · India
              </p>
              <h1
                className="font-bold tracking-tight text-[#17243A] text-balance leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)' }}
              >
                Hire on verified skill fit. Grow with clear feedback.
              </h1>
              <p className="mt-5 text-base text-[#526783] leading-relaxed max-w-xl">
                SPARS connects hiring companies and job seekers through structured resume parsing and weighted qualification analysis—giving recruiters ranked shortlists and candidates actionable guidance.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  onClick={() =>
                    onNavigate('auth', { authMode: 'signup', role: 'recruiter' })
                  }
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>I Want to Hire</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    onNavigate('auth', { authMode: 'signup', role: 'candidate' })
                  }
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#17243A] bg-white border border-[#D4D1C7] hover:border-[#17243A] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>I Want to Work</span>
                </button>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-[#E4E2DA] flex flex-wrap items-center gap-6 text-xs text-[#7A8491]">
              <span>PDF & DOCX Parsing</span>
              <span aria-hidden="true">·</span>
              <span>0–100% Explainable Match</span>
              <span aria-hidden="true">·</span>
              <span>Qualification-Only Fairness</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-[#E4E2DA] bg-[#17243A]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_recruitment_workspace_1796744396287.jpg"
                  alt="Engineering and product hiring team reviewing candidate qualifications"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col justify-end p-8 bg-gradient-to-br from-[#17243A] to-[#2B4162] text-white">
                  <Briefcase className="w-8 h-8 text-[#4E9A91] mb-3" />
                  <p className="text-lg font-semibold">SPARS Workspace</p>
                  <p className="text-sm text-white/75 mt-1">
                    Structured resume extraction and role-specific candidate ranking.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 4-Column Proof Strip */}
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[#E4E2DA] border border-[#E4E2DA] rounded-xl overflow-hidden">
          <div className="bg-white p-6">
            <p className="font-mono text-xl font-semibold text-[#17243A] tabular-nums">
              45% / 20% / 25% / 10%
            </p>
            <p className="text-sm font-medium text-[#263238] mt-1.5">
              Auditable Weight Formula
            </p>
            <p className="text-xs text-[#7A8491] mt-1 leading-relaxed">
              Required skills, preferred skills, experience, and education scored transparently.
            </p>
          </div>
          <div className="bg-white p-6">
            <p className="font-mono text-xl font-semibold text-[#17243A] tabular-nums">
              PDF & DOCX
            </p>
            <p className="text-sm font-medium text-[#263238] mt-1.5">
              Instant Text Extraction
            </p>
            <p className="text-xs text-[#7A8491] mt-1 leading-relaxed">
              Structured work history, certifications, and skills extracted directly on upload.
            </p>
          </div>
          <div className="bg-white p-6">
            <p className="font-mono text-xl font-semibold text-[#4E9A91] tabular-nums">
              Job-Bound RBAC
            </p>
            <p className="text-sm font-medium text-[#263238] mt-1.5">
              Strict Data Isolation
            </p>
            <p className="text-xs text-[#7A8491] mt-1 leading-relaxed">
              Recruiters access only applicants to their roles; candidates control their profiles.
            </p>
          </div>
          <div className="bg-white p-6">
            <p className="font-mono text-xl font-semibold text-[#17243A] tabular-nums">
              Two-Way Insights
            </p>
            <p className="text-sm font-medium text-[#263238] mt-1.5">
              Actionable Gap Guidance
            </p>
            <p className="text-xs text-[#7A8491] mt-1 leading-relaxed">
              Applicants receive concrete skill gap analysis and resume improvement steps.
            </p>
          </div>
        </div>
      </section>

      {/* For Companies Section */}
      <section
        id="for-companies"
        className="border-t border-[#E4E2DA] bg-white py-16 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-[#E4E2DA] aspect-[4/3] bg-[#F7F6F2]">
              {!recImgFailed ? (
                <img
                  src="/src/assets/images/feature_screening_editorial_1796744395994.jpg"
                  alt="Recruiter workstation showing structured candidate screening"
                  referrerPolicy="no-referrer"
                  onError={() => setRecImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-[#526783]">
                  <FileSearch className="w-10 h-10" />
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-[#4E9A91]">For Hiring Teams</p>
            <h2 className="text-3xl font-bold tracking-tight text-[#17243A] text-balance">
              Decision support built for disciplined hiring
            </h2>
            <div className="space-y-5 pt-2">
              <div className="flex items-start gap-3.5">
                <Check className="w-5 h-5 text-[#4E9A91] mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#17243A]">
                    01. Job-Specific Resume Repositories
                  </h3>
                  <p className="text-sm text-[#526783] mt-1 leading-relaxed">
                    Batch upload PDF or DOCX resumes directly under any job description or receive candidate applications—every file stays indexed to its exact role ID.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <Check className="w-5 h-5 text-[#4E9A91] mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#17243A]">
                    02. Transparent Ranking & Score Breakdowns
                  </h3>
                  <p className="text-sm text-[#526783] mt-1 leading-relaxed">
                    Inspect matched skills, missing requirements, experience comparisons, and weighted scoring math before shortlisting, scheduling interviews, or recording team notes.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <Scale className="w-5 h-5 text-[#4E9A91] mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#17243A]">
                    03. Qualification-Only Evaluation Guardrails
                  </h3>
                  <p className="text-sm text-[#526783] mt-1 leading-relaxed">
                    Screening evaluates strictly job-relevant skills, experience, and credentials—never protected characteristics—supporting human judgment rather than replacing it.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* For Candidates Section */}
      <section id="for-candidates" className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 order-2 lg:order-1">
            <p className="text-sm font-medium text-[#4E9A91]">For Job Seekers</p>
            <h2 className="text-3xl font-bold tracking-tight text-[#17243A] text-balance">
              Know where you stand before and after you apply
            </h2>
            <div className="space-y-5 pt-2">
              <div className="flex items-start gap-3.5">
                <UserCheck className="w-5 h-5 text-[#4E9A91] mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#17243A]">
                    01. Living Resume Library & Instant Preview
                  </h3>
                  <p className="text-sm text-[#526783] mt-1 leading-relaxed">
                    Upload PDF or DOCX resumes, inspect extracted skills and work history, and replace versions anytime—automatically updating active compatibility analyses.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <Check className="w-5 h-5 text-[#4E9A91] mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-[#17243A]">
                    02. Personalized Role Recommendations
                  </h3>
                  <p className="text-sm text-[#526783] mt-1 leading-relaxed">
                    Discover open positions matched to your parsed skills and experience, filter by salary, location, and work mode, and track every interview stage in real time.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 order-1 lg:order-2">
            <div className="rounded-xl overflow-hidden border border-[#E4E2DA] aspect-[4/3] bg-white">
              {!candImgFailed ? (
                <img
                  src="/src/assets/images/feature_candidate_growth_1796744397066.jpg"
                  alt="Software engineer reviewing career readiness and technical notes"
                  referrerPolicy="no-referrer"
                  onError={() => setCandImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-[#526783]">
                  <UserCheck className="w-10 h-10" />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Live Open Roles Preview */}
      <section className="border-t border-[#E4E2DA] bg-white py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-sm font-medium text-[#4E9A91]">Live Marketplace</p>
              <h2 className="text-2xl font-bold text-[#17243A] mt-1">
                Featured Open Positions
              </h2>
            </div>
            <button
              onClick={() => onNavigate('find-jobs')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#17243A] hover:text-[#4E9A91] transition-colors whitespace-nowrap"
            >
              <span>Browse All Jobs</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {featuredJobs.map((job) => (
              <div
                key={job.id}
                className="bg-[#F7F6F2] border border-[#E4E2DA] rounded-xl p-6 flex flex-col justify-between hover:border-[#526783] transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-4 text-xs text-[#7A8491]">
                    <span>
                      {job.company?.name} · {job.department}
                    </span>
                    <span className="font-mono tabular-nums">{job.jobCode}</span>
                  </div>
                  <h3 className="text-lg font-semibold text-[#17243A] mt-2">
                    {job.title}
                  </h3>
                  <p className="text-xs text-[#526783] mt-1.5">
                    {job.location} · {job.workMode} · {job.employmentType} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatSalaryRange(job.salaryMin, job.salaryMax, job.salaryCurrency)}
                    </span>
                  </p>
                  <p className="text-sm text-[#526783] mt-3 line-clamp-2 leading-relaxed">
                    {job.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E4E2DA] flex items-center justify-between gap-4">
                  <span className="text-xs text-[#7A8491] truncate">
                    Skills: {job.requiredSkills.slice(0, 4).join(', ')}
                  </span>
                  <button
                    onClick={() => onNavigate('job-details', { jobId: job.id })}
                    className="text-xs font-semibold text-[#17243A] hover:text-[#4E9A91] whitespace-nowrap shrink-0"
                  >
                    View Role
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E4E2DA] bg-[#F7F6F2] py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#7A8491]">
          <BrandLogo />
          <p>
            Smart Profile Analysis and Resume Screening · Built for Indian hiring teams and talent.
          </p>
          <div className="flex items-center gap-5">
            <button
              onClick={() => onNavigate('find-jobs')}
              className="hover:text-[#17243A]"
            >
              Find Jobs
            </button>
            <button
              onClick={() => onNavigate('auth', { authMode: 'signin' })}
              className="hover:text-[#17243A]"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
