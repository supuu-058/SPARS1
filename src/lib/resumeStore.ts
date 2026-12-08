import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase.ts';
import {
  extractResumeProfileWithAI,
  isTransientAIScreenerError,
} from './ai-screener.ts';
import {
  getActiveUserMeta,
  loadCandidateProfile,
  numericIdFromUid,
  saveCandidateProfile,
} from './userStore.ts';
import type {
  CandidateProfile,
  ParsedResumeProfile,
  ResumeItem,
} from '../types.ts';

export const RESUMES_STORAGE_PREFIX = 'spars_static_resumes_';
const MAX_RESUME_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_FIRESTORE_TEXT_CHARS = 45000;
const IDB_NAME = 'spars_resume_files_db';
const IDB_STORE = 'pdf_blobs';

export interface StoredResume extends ResumeItem {
  ownerUid: string;
  extractedText: string;
  base64Pdf: string | null;
}

const memoryPdfBlobs = new Map<string, string>();

function blobKey(uid: string, resumeId: number): string {
  return `${uid}_${resumeId}`;
}

function readLocalResumes(uid: string): StoredResume[] {
  try {
    const raw = localStorage.getItem(`${RESUMES_STORAGE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredResume[]) : [];
  } catch {
    return [];
  }
}

function writeLocalResumes(uid: string, list: StoredResume[]): void {
  try {
    // Strip heavy base64Pdf from localStorage so we never exceed the 5MB origin quota
    const compact = list.map((item) => ({
      ...item,
      base64Pdf: null,
      extractedText: (item.extractedText || '').slice(0, MAX_FIRESTORE_TEXT_CHARS),
    }));
    localStorage.setItem(`${RESUMES_STORAGE_PREFIX}${uid}`, JSON.stringify(compact));
  } catch (err) {
    console.warn('Unable to cache resumes in localStorage:', err);
  }
}

async function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Firestore timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveResumePdfBlob(
  uid: string,
  resumeId: number,
  base64Pdf: string | null
): Promise<void> {
  const key = blobKey(uid, resumeId);
  if (!base64Pdf) {
    memoryPdfBlobs.delete(key);
    return;
  }
  memoryPdfBlobs.set(key, base64Pdf);
  const database = await openBlobDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(base64Pdf, key);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

export async function getResumePdfBase64(
  uid: string,
  resumeId: number
): Promise<string | null> {
  const key = blobKey(uid, resumeId);
  const mem = memoryPdfBlobs.get(key);
  if (mem) return mem;

  const database = await openBlobDb();
  if (database) {
    const stored = await new Promise<string | null>((resolve) => {
      try {
        const tx = database.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => {
          database.close();
          resolve(typeof req.result === 'string' ? req.result : null);
        };
        req.onerror = () => {
          database.close();
          resolve(null);
        };
      } catch {
        database.close();
        resolve(null);
      }
    });
    if (stored) {
      memoryPdfBlobs.set(key, stored);
      return stored;
    }
  }

  // Legacy fallback if base64Pdf was cached on the resume record itself
  const legacy = readLocalResumes(uid).find((r) => r.id === resumeId);
  return legacy?.base64Pdf || null;
}

async function deleteResumePdfBlob(uid: string, resumeId: number): Promise<void> {
  const key = blobKey(uid, resumeId);
  memoryPdfBlobs.delete(key);
  const database = await openBlobDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Unable to read "${file.name}" as base64.`));
      }
    };
    reader.onerror = () =>
      reject(new Error(`Failed to read "${file.name}" in browser.`));
    reader.readAsDataURL(file);
  });
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error(`Unable to read "${file.name}" binary buffer.`));
      }
    };
    reader.onerror = () =>
      reject(new Error(`Failed to read "${file.name}" in browser.`));
    reader.readAsArrayBuffer(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Unable to read "${file.name}" as text.`));
      }
    };
    reader.onerror = () =>
      reject(new Error(`Failed to read "${file.name}" in browser.`));
    reader.readAsText(file, 'utf-8');
  });
}

async function extractDocxViaNativeZip(buffer: ArrayBuffer): Promise<string> {
  if (typeof DecompressionStream === 'undefined') return '';
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const collected: string[] = [];

  let offset = 0;
  while (offset + 30 <= bytes.length) {
    // Local file header signature: 0x04034b50
    if (view.getUint32(offset, true) !== 0x04034b50) {
      offset++;
      continue;
    }
    const compression = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const fileNameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    if (dataStart + compressedSize > bytes.length) break;

    const entryName = decoder.decode(bytes.subarray(nameStart, nameStart + fileNameLen));
    const compressedSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (
      /^word\/(document|header\d*|footer\d*)\.xml$/i.test(entryName) &&
      compressedSize > 0
    ) {
      try {
        let xmlText = '';
        if (compression === 0) {
          xmlText = decoder.decode(compressedSlice);
        } else if (compression === 8) {
          const ds = new DecompressionStream('deflate-raw');
          const writer = ds.writable.getWriter();
          void writer.write(new Uint8Array(compressedSlice));
          void writer.close();
          const decompressed = await new Response(ds.readable).arrayBuffer();
          xmlText = decoder.decode(decompressed);
        }
        if (xmlText) {
          const textOnly = xmlText
            .replace(/<\/w:p>/gi, '\n')
            .replace(/<w:tab\b[^>]*\/>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/[ \t]+/g, ' ')
            .replace(/\n\s+/g, '\n')
            .trim();
          if (textOnly) collected.push(textOnly);
        }
      } catch {
        // Ignore single XML entry decompression failures
      }
    }
    offset = dataStart + Math.max(compressedSize, 1);
  }

  return collected.join('\n\n').trim();
}

export async function readResumeFileInBrowser(file: File): Promise<{
  text: string;
  base64Pdf: string | null;
  mimeType: string;
}> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty. Please choose a valid resume file.`);
  }
  if (file.size > MAX_RESUME_FILE_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the 15 MB browser upload limit. Please upload a smaller PDF, DOCX, or TXT file.`
    );
  }

  const lower = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
  const isDocx =
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx');
  const isText =
    file.type.startsWith('text/') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.rtf');

  if (isPdf) {
    const dataUrl = await readFileAsDataUrl(file);
    const base64Index = dataUrl.indexOf('base64,');
    const base64Pdf =
      base64Index >= 0 ? dataUrl.slice(base64Index + 7).trim() : '';
    if (!base64Pdf) {
      throw new Error(`Could not read PDF bytes from "${file.name}".`);
    }
    return {
      text: '',
      base64Pdf,
      mimeType: 'application/pdf',
    };
  }

  if (isDocx) {
    const arrayBuffer = await readFileAsArrayBuffer(file);
    let text = '';
    try {
      const mammothModule = (await import('mammoth')) as unknown as {
        extractRawText?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value?: string }>;
        default?: {
          extractRawText?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value?: string }>;
        };
      };
      const extractRawText =
        mammothModule.extractRawText ?? mammothModule.default?.extractRawText;
      if (typeof extractRawText === 'function') {
        const result = await extractRawText({ arrayBuffer });
        text = (result?.value || '').replace(/\u0000/g, '').trim();
      }
    } catch (err) {
      console.warn('Mammoth browser DOCX extraction fallback triggered:', err);
    }

    if (!text) {
      text = (await extractDocxViaNativeZip(arrayBuffer))
        .replace(/\u0000/g, '')
        .trim();
    }

    if (!text) {
      throw new Error(
        `Could not extract readable text from "${file.name}". Please ensure it is a valid DOCX file or export it as a PDF.`
      );
    }

    return {
      text,
      base64Pdf: null,
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (isText) {
    const raw = await readFileAsText(file);
    const cleaned = (
      lower.endsWith('.rtf')
        ? raw
            .replace(/\\par[d]?/g, '\n')
            .replace(/\{\*?\\[^{}]+}|\\[a-z]+\d*\s?|[{}]/gi, ' ')
        : raw
    )
      .replace(/\u0000/g, '')
      .replace(/\r\n/g, '\n')
      .trim();

    if (!cleaned) {
      throw new Error(`No readable text found inside "${file.name}".`);
    }

    return {
      text: cleaned,
      base64Pdf: null,
      mimeType: 'text/plain',
    };
  }

  throw new Error(
    `Unsupported file type for "${file.name}". Please upload a PDF, DOCX, or TXT resume.`
  );
}

export function buildTextSummaryFromProfile(
  profile: ParsedResumeProfile | null,
  fallbackLabel: string
): string {
  if (!profile) return fallbackLabel;
  const lines: string[] = [];
  if (profile.candidateName) lines.push(profile.candidateName);
  const contact = [profile.email, profile.phone, profile.location]
    .filter(Boolean)
    .join(' · ');
  if (contact) lines.push(contact);
  if (profile.summary) lines.push('', profile.summary);
  if (profile.skills?.length) {
    lines.push('', `Skills: ${profile.skills.join(', ')}`);
  }
  if (profile.totalExperienceYears) {
    lines.push(`Total Experience: ${profile.totalExperienceYears} years`);
  }
  if (profile.workHistory?.length) {
    lines.push('', 'Experience:');
    for (const w of profile.workHistory) {
      lines.push(`- ${w.title} at ${w.company} (${w.duration})`);
      for (const h of w.highlights || []) {
        lines.push(`  • ${h}`);
      }
    }
  }
  if (profile.education?.length) {
    lines.push('', 'Education:');
    for (const ed of profile.education) {
      lines.push(
        `- ${ed.degree}${ed.institution ? `, ${ed.institution}` : ''}${ed.year ? ` (${ed.year})` : ''}`
      );
    }
  }
  if (profile.certifications?.length) {
    lines.push('', `Certifications: ${profile.certifications.join(', ')}`);
  }
  return lines.join('\n').trim() || fallbackLabel;
}

function sanitizeResumeForStorage(item: StoredResume): StoredResume {
  return {
    id: item.id,
    candidateId: item.candidateId ?? null,
    jobId: item.jobId ?? null,
    title: item.title,
    fileName: item.fileName,
    mimeType: item.mimeType,
    fileSize: item.fileSize,
    parsedProfile: item.parsedProfile ?? null,
    isPrimary: Boolean(item.isPrimary),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ownerUid: item.ownerUid,
    extractedText: (item.extractedText || '').slice(0, MAX_FIRESTORE_TEXT_CHARS),
    base64Pdf: null,
    ...(item.jobTitle !== undefined ? { jobTitle: item.jobTitle } : {}),
    ...(item.jobCode !== undefined ? { jobCode: item.jobCode } : {}),
    ...(item.candidateName !== undefined ? { candidateName: item.candidateName } : {}),
    ...(item.candidateEmail !== undefined ? { candidateEmail: item.candidateEmail } : {}),
    ...(item.applicationId !== undefined ? { applicationId: item.applicationId } : {}),
    ...(item.matchScore !== undefined ? { matchScore: item.matchScore } : {}),
    ...(item.stage !== undefined ? { stage: item.stage } : {}),
  };
}

function toFirestoreResumeDoc(item: StoredResume): Record<string, unknown> {
  const clean = sanitizeResumeForStorage(item);
  return {
    id: clean.id,
    candidateId: clean.candidateId ?? null,
    jobId: clean.jobId ?? null,
    title: clean.title,
    fileName: clean.fileName,
    mimeType: clean.mimeType,
    fileSize: clean.fileSize,
    parsedProfile: clean.parsedProfile
      ? JSON.parse(JSON.stringify(clean.parsedProfile))
      : null,
    isPrimary: clean.isPrimary,
    createdAt: clean.createdAt,
    updatedAt: clean.updatedAt,
    ownerUid: clean.ownerUid,
    extractedText: clean.extractedText,
    jobTitle: clean.jobTitle ?? null,
    jobCode: clean.jobCode ?? null,
    candidateName: clean.candidateName ?? null,
    candidateEmail: clean.candidateEmail ?? null,
    applicationId: clean.applicationId ?? null,
    matchScore: clean.matchScore ?? null,
    stage: clean.stage ?? null,
  };
}

export async function loadUserResumes(uid: string): Promise<StoredResume[]> {
  const cached = readLocalResumes(uid);
  if (!uid || uid === 'guest') {
    return cached;
  }

  try {
    const snap = await withTimeout(
      getDocs(collection(db, 'users', uid, 'resumes'))
    );
    if (!snap.empty) {
      const merged = new Map<number, StoredResume>();
      for (const item of cached) {
        merged.set(item.id, item);
      }
      snap.forEach((docSnap) => {
        const data = docSnap.data() as StoredResume;
        if (!data || typeof data.id !== 'number') return;
        const prev = merged.get(data.id);
        if (
          !prev ||
          (data.updatedAt || '') >= (prev.updatedAt || '')
        ) {
          merged.set(data.id, sanitizeResumeForStorage(data));
        }
      });
      const list = Array.from(merged.values()).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      writeLocalResumes(uid, list);
      return list;
    }
  } catch (err) {
    console.warn('Firestore resume list read fell back to localStorage:', err);
  }

  return cached;
}

export async function saveUserResumeRecord(
  uid: string,
  item: StoredResume,
  base64Pdf?: string | null
): Promise<StoredResume> {
  if (base64Pdf !== undefined) {
    await saveResumePdfBlob(uid, item.id, base64Pdf);
  }

  const sanitized = sanitizeResumeForStorage(item);
  const current = readLocalResumes(uid);
  const idx = current.findIndex((r) => r.id === sanitized.id);
  if (idx >= 0) {
    current[idx] = sanitized;
  } else {
    current.unshift(sanitized);
  }
  writeLocalResumes(uid, current);

  if (uid && uid !== 'guest') {
    try {
      await withTimeout(
        setDoc(
          doc(db, 'users', uid, 'resumes', String(sanitized.id)),
          toFirestoreResumeDoc(sanitized),
          { merge: true }
        )
      );
    } catch (err) {
      console.warn('Firestore resume write fell back to localStorage:', err);
    }
  }

  return sanitized;
}

export async function saveAllUserResumes(
  uid: string,
  list: StoredResume[]
): Promise<void> {
  writeLocalResumes(uid, list);
  if (!uid || uid === 'guest') return;
  try {
    await Promise.all(
      list.map((item) =>
        withTimeout(
          setDoc(
            doc(db, 'users', uid, 'resumes', String(item.id)),
            toFirestoreResumeDoc(item),
            { merge: true }
          )
        )
      )
    );
  } catch (err) {
    console.warn('Firestore bulk resume sync fell back to localStorage:', err);
  }
}

export async function setPrimaryUserResume(
  uid: string,
  resumeId: number
): Promise<StoredResume[]> {
  const list = await loadUserResumes(uid);
  const now = new Date().toISOString();
  const updated = list.map((r) => ({
    ...r,
    isPrimary: r.id === resumeId,
    updatedAt: r.id === resumeId ? now : r.updatedAt,
  }));
  await saveAllUserResumes(uid, updated);
  return updated;
}

export async function deleteUserResumeRecord(
  uid: string,
  resumeId: number
): Promise<void> {
  const remaining = readLocalResumes(uid).filter((r) => r.id !== resumeId);
  writeLocalResumes(uid, remaining);
  await deleteResumePdfBlob(uid, resumeId);

  if (uid && uid !== 'guest') {
    try {
      await withTimeout(
        deleteDoc(doc(db, 'users', uid, 'resumes', String(resumeId)))
      );
    } catch (err) {
      console.warn('Firestore resume delete fell back to localStorage:', err);
    }
  }
}

export async function enrichCandidateProfileFromResume(
  uid: string,
  parsedProfile: ParsedResumeProfile | null,
  isPrimaryOrEmpty: boolean
): Promise<void> {
  if (!parsedProfile || !uid || uid === 'guest') return;
  const activeMeta = getActiveUserMeta();
  const userNumericId = numericIdFromUid(uid);
  const existing: CandidateProfile = (await loadCandidateProfile(uid)) || {
    id: userNumericId,
    userId: userNumericId,
    fullName: activeMeta?.fullName || parsedProfile.candidateName || '',
    email: activeMeta?.email || parsedProfile.email || '',
    headline: '',
    location: '',
    yearsExperience: 0,
    highestEducation: '',
    skills: [],
    summary: '',
    linkedinUrl: '',
    portfolioUrl: '',
  };

  if (!isPrimaryOrEmpty && existing.skills.length > 0) return;

  const updated: CandidateProfile = {
    ...existing,
    fullName: existing.fullName || parsedProfile.candidateName || '',
    headline:
      existing.headline ||
      parsedProfile.workHistory?.[0]?.title ||
      '',
    skills:
      parsedProfile.skills.length > 0
        ? Array.from(new Set([...parsedProfile.skills, ...existing.skills])).slice(0, 40)
        : existing.skills,
    yearsExperience: Math.max(
      existing.yearsExperience || 0,
      Math.round(Number(parsedProfile.totalExperienceYears) || 0)
    ),
    highestEducation:
      existing.highestEducation || parsedProfile.education?.[0]?.degree || '',
    summary: existing.summary || parsedProfile.summary || '',
    location: existing.location || parsedProfile.location || '',
  };

  await saveCandidateProfile(uid, updated);
}

export async function uploadCandidateResumesInBrowser(
  uid: string,
  files: File[]
): Promise<{ uploaded: StoredResume[]; warning?: string }> {
  const existing = await loadUserResumes(uid);
  const userNumericId = numericIdFromUid(uid);
  const uploaded: StoredResume[] = [];
  let pendingCount = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    const { text, base64Pdf, mimeType } = await readResumeFileInBrowser(file);
    const id = Date.now() + i;

    let parsedProfile: ParsedResumeProfile | null = null;
    try {
      parsedProfile = await extractResumeProfileWithAI(
        text,
        file.name,
        base64Pdf || undefined
      );
    } catch (aiErr) {
      if (!isTransientAIScreenerError(aiErr)) {
        throw aiErr;
      }
      pendingCount++;
    }

    const shouldBePrimary = existing.length === 0 && i === 0;
    const resolvedText =
      text || buildTextSummaryFromProfile(parsedProfile, file.name);
    const now = new Date().toISOString();

    const item: StoredResume = {
      id,
      candidateId: userNumericId,
      jobId: null,
      title: file.name.replace(/\.[^/.]+$/, ''),
      fileName: file.name,
      mimeType,
      fileSize: file.size,
      parsedProfile,
      isPrimary: shouldBePrimary,
      createdAt: now,
      updatedAt: now,
      ownerUid: uid,
      extractedText: resolvedText,
      base64Pdf: null,
    };

    await saveUserResumeRecord(uid, item, base64Pdf);
    await enrichCandidateProfileFromResume(uid, parsedProfile, shouldBePrimary);
    uploaded.push(item);
  }

  return {
    uploaded,
    warning:
      pendingCount > 0
        ? `${pendingCount} resume(s) were saved, but AI parsing is temporarily busy due to high demand. You can still preview, download, or apply with this resume.`
        : undefined,
  };
}

export async function getResumeDownloadBlobFromStore(
  uid: string,
  resumeId: number
): Promise<Blob | null> {
  const resumes = await loadUserResumes(uid);
  const res = resumes.find((r) => r.id === resumeId);
  if (!res) return null;

  const base64Pdf = await getResumePdfBase64(uid, resumeId);
  if (base64Pdf) {
    const byteChars = atob(base64Pdf);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    return new Blob([new Uint8Array(byteNumbers)], { type: 'application/pdf' });
  }

  return new Blob([res.extractedText || res.fileName], {
    type: 'text/plain;charset=utf-8',
  });
}
