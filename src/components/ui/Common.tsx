import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, downloadResumeFile } from '../../lib/api.ts';
import type { ParsedResumeProfile } from '../../types.ts';

import { INDIA_LOCATIONS } from '../../lib/india.ts';

export const BRAND_LOGO_SRC =
  '/assets/aistudio/WhatsApp_Image_2026-12-08_at_23.26.36_f3d512ed.jpeg';

export const BrandLogo: React.FC<{
  variant?: 'light' | 'dark' | 'stacked';
  showSubtitle?: boolean;
}> = ({ variant = 'light', showSubtitle = false }) => {
  if (variant === 'stacked') {
    return (
      <span className="inline-flex flex-col items-center">
        <img
          src={BRAND_LOGO_SRC}
          alt="SPARS — Smart Profile Analysis and Resume Screening"
          className="h-24 w-auto object-contain rounded-lg mix-blend-multiply"
        />
      </span>
    );
  }

  const isDark = variant === 'dark';
  return (
    <span className="inline-flex items-center gap-2.5 shrink-0 text-left">
      <span
        className={`inline-flex items-center justify-center rounded-lg overflow-hidden shrink-0 ${
          isDark ? 'bg-[#F7F6F2] p-0.5 border border-white/15' : ''
        }`}
      >
        <img
          src={BRAND_LOGO_SRC}
          alt="SPARS logo"
          className={`w-auto object-contain rounded-md ${
            isDark ? 'h-9' : 'h-10 mix-blend-multiply'
          }`}
        />
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={`text-lg font-extrabold tracking-[0.14em] ${
            isDark ? 'text-white' : 'text-[#17243A]'
          }`}
        >
          SPARS
        </span>
        {showSubtitle && (
          <span
            className={`text-[10px] font-medium tracking-[0.04em] mt-1 hidden sm:block ${
              isDark ? 'text-white/70' : 'text-[#526783]'
            }`}
          >
            Smart Profile Analysis &amp; Resume Screening
          </span>
        )}
      </span>
    </span>
  );
};

export function formatSalaryRange(
  min: number | null,
  max: number | null,
  _currency = 'INR'
) {
  if (!min && !max) return 'Competitive compensation';
  const fmt = (n: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n);
  if (min && max) return `${fmt(min)} – ${fmt(max)}`;
  if (min) return `From ${fmt(min)}`;
  return `Up to ${fmt(max!)}`;
}

export function formatDateShort(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const IndiaLocationSelect: React.FC<{
  value: string;
  onChange: (val: string) => void;
  required?: boolean;
  className?: string;
}> = ({ value, onChange, required, className = '' }) => {
  const isPreset = INDIA_LOCATIONS.includes(value);
  const [customMode, setCustomMode] = useState(Boolean(value && !isPreset));

  useEffect(() => {
    if (value && INDIA_LOCATIONS.includes(value)) {
      setCustomMode(false);
    } else if (value && !INDIA_LOCATIONS.includes(value)) {
      setCustomMode(true);
    }
  }, [value]);

  const selectValue = customMode ? '__custom__' : isPreset ? value : '';

  return (
    <div className="space-y-2">
      <select
        required={required && !customMode}
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === '__custom__') {
            setCustomMode(true);
            if (isPreset) onChange('');
          } else {
            setCustomMode(false);
            onChange(next);
          }
        }}
        className={`w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg bg-white focus:outline-none focus:border-[#17243A] ${className}`}
      >
        <option value="">Select Indian city or Remote (India)</option>
        {INDIA_LOCATIONS.map((loc) => (
          <option key={loc} value={loc}>
            {loc}
          </option>
        ))}
        <option value="__custom__">Other city in India...</option>
      </select>
      {customMode && (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter city & state in India (e.g. Mysuru, Karnataka)"
          className="w-full px-3.5 py-2 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
        />
      )}
    </div>
  );
};

export const StageIndicator: React.FC<{ stage: string }> = ({ stage }) => {
  const map: Record<
    string,
    { label: string; colorClass: string; icon: React.ReactNode }
  > = {
    new: {
      label: 'New Applicant',
      colorClass: 'text-[#526783]',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    screening: {
      label: 'AI Screened',
      colorClass: 'text-[#4E9A91]',
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    shortlisted: {
      label: 'Shortlisted',
      colorClass: 'text-[#15803D]',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    interview: {
      label: 'Interview Scheduled',
      colorClass: 'text-[#17243A]',
      icon: <UserCheck className="w-3.5 h-3.5" />,
    },
    offer: {
      label: 'Offer Extended',
      colorClass: 'text-[#15803D]',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    rejected: {
      label: 'Not Selected',
      colorClass: 'text-[#B91C1C]',
      icon: <XCircle className="w-3.5 h-3.5" />,
    },
  };
  const cfg = map[stage] || map.new;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${cfg.colorClass}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
};

export const MatchScoreDisplay: React.FC<{
  score: number | null | undefined;
  size?: 'sm' | 'lg';
}> = ({ score, size = 'sm' }) => {
  const val = typeof score === 'number' ? score : 0;
  const color =
    val >= 80
      ? '#15803D'
      : val >= 60
      ? '#4E9A91'
      : val >= 45
      ? '#B45309'
      : '#B91C1C';
  const label =
    val >= 80
      ? 'Strong Fit'
      : val >= 60
      ? 'Good Match'
      : val >= 45
      ? 'Partial Fit'
      : 'Low Match';

  if (size === 'lg') {
    const radius = 44;
    const circ = 2 * Math.PI * radius;
    const offset = circ - (val / 100) * circ;
    return (
      <div className="flex items-center gap-4">
        <div className="relative w-28 h-28 shrink-0">
          <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r={radius}
              stroke="#E4E2DA"
              strokeWidth="8"
              fill="none"
            />
            <circle
              cx="50"
              cy="50"
              r={radius}
              stroke={color}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
              fill="none"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-2xl font-semibold text-[#17243A] tabular-nums">
              {val}%
            </span>
          </div>
        </div>
        <div>
          <p className="text-xs font-medium text-[#7A8491]">Qualification Match</p>
          <p className="text-lg font-semibold text-[#17243A] mt-0.5">{label}</p>
          <p className="text-xs text-[#526783] mt-1">
            Weighted across skills, experience, and education
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 font-mono tabular-nums">
      <span className="text-sm font-semibold" style={{ color }}>
        {typeof score === 'number' ? `${val}%` : '—'}
      </span>
      <span className="text-xs font-sans text-[#7A8491]">
        {typeof score === 'number' ? label : 'Pending'}
      </span>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="bg-white border border-[#E4E2DA] rounded-xl p-10 text-center">
    <h3 className="text-base font-semibold text-[#17243A]">{title}</h3>
    <p className="text-sm text-[#7A8491] max-w-md mx-auto mt-2 leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        className="mt-5 inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-white bg-[#17243A] hover:bg-[#243656] rounded-lg transition-colors whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingRows: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="h-16 bg-white border border-[#E4E2DA] rounded-xl animate-pulse"
      />
    ))}
  </div>
);

export const ErrorBanner: React.FC<{
  message: string | null;
  onDismiss?: () => void;
}> = ({ message, onDismiss }) => {
  if (!message) return null;
  return (
    <div className="flex items-start justify-between gap-3 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] px-4 py-3 rounded-lg text-sm">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-[#991B1B] hover:opacity-75 shrink-0"
          aria-label="Dismiss error"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export const ResumePreviewModal: React.FC<{
  resumeId: number | null;
  onClose: () => void;
}> = ({ resumeId, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    id: number;
    title: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    extractedText: string;
    parsedProfile: ParsedResumeProfile | null;
    base64Pdf: string | null;
  } | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!resumeId) return;
    let active = true;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    apiFetch<{
      id: number;
      title: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      extractedText: string;
      parsedProfile: ParsedResumeProfile | null;
      base64Pdf: string | null;
    }>(`/api/resumes/${resumeId}/preview`)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.base64Pdf) {
          const byteChars = atob(res.base64Pdf);
          const byteNumbers = new Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteNumbers[i] = byteChars.charCodeAt(i);
          }
          const blob = new Blob([new Uint8Array(byteNumbers)], {
            type: 'application/pdf',
          });
          createdUrl = URL.createObjectURL(blob);
          setPdfUrl(createdUrl);
        } else {
          setPdfUrl(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Preview failed.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [resumeId]);

  if (!resumeId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#17243A]/50 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E4E2DA] rounded-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4E2DA]">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="w-5 h-5 text-[#4E9A91] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#17243A] truncate">
                {data?.fileName || 'Resume Preview'}
              </h3>
              {data && (
                <p className="text-xs text-[#7A8491]">
                  {(data.fileSize / 1024).toFixed(1)} KB · Extracted & Parsed
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {data && (
              <button
                onClick={() => downloadResumeFile(data.id, data.fileName)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#17243A] border border-[#D4D1C7] rounded-lg hover:bg-[#F7F6F2] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-[#7A8491] hover:text-[#17243A] rounded-lg"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-[#F7F6F2]">
          {loading && <LoadingRows count={4} />}
          {error && <ErrorBanner message={error} />}
          {!loading && !error && data && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <div className="lg:col-span-3 bg-white border border-[#E4E2DA] rounded-lg overflow-hidden">
                {pdfUrl ? (
                  <iframe
                    src={pdfUrl}
                    title={data.fileName}
                    className="w-full h-[540px]"
                  />
                ) : (
                  <div className="p-6">
                    <p className="text-xs font-semibold text-[#526783] mb-3">
                      Extracted Document Text
                    </p>
                    <pre className="whitespace-pre-wrap font-sans text-sm text-[#263238] leading-relaxed">
                      {data.extractedText || 'No plain text content extracted.'}
                    </pre>
                  </div>
                )}
              </div>
              <div className="lg:col-span-2 bg-white border border-[#E4E2DA] rounded-lg p-5 space-y-4">
                <h4 className="text-sm font-semibold text-[#17243A]">
                  Structured AI Extraction
                </h4>
                {data.parsedProfile ? (
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="text-xs text-[#7A8491]">Candidate</p>
                      <p className="font-medium text-[#17243A]">
                        {data.parsedProfile.candidateName || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#7A8491]">Experience</p>
                      <p className="font-mono text-sm text-[#17243A] tabular-nums">
                        {data.parsedProfile.totalExperienceYears} years
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#7A8491]">Summary</p>
                      <p className="text-xs text-[#526783] leading-relaxed">
                        {data.parsedProfile.summary || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#7A8491] mb-1">Extracted Skills</p>
                      <p className="text-xs text-[#263238] leading-relaxed">
                        {data.parsedProfile.skills.join(' · ') || 'None detected'}
                      </p>
                    </div>
                    {data.parsedProfile.education.length > 0 && (
                      <div>
                        <p className="text-xs text-[#7A8491] mb-1">Education</p>
                        {data.parsedProfile.education.map((edu, i) => (
                          <p key={i} className="text-xs text-[#263238]">
                            {edu.degree}
                            {edu.institution ? ` — ${edu.institution}` : ''}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#7A8491]">
                    Structured details will populate after screening.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
