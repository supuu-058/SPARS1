import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _pgliteClient: PGlite | undefined;
  var _pgliteInitPromise: Promise<void> | undefined;
}

const useExternalPostgres = Boolean(process.env.SQL_HOST);

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function getPgliteClient(): PGlite {
  if (!global._pgliteClient) {
    const dataDir = path.resolve(process.cwd(), '.data', 'pglite');
    fs.mkdirSync(dataDir, { recursive: true });
    global._pgliteClient = new PGlite(dataDir);
  }
  return global._pgliteClient;
}

export async function ensureDatabaseReady(): Promise<void> {
  if (useExternalPostgres) return;
  if (!global._pgliteInitPromise) {
    global._pgliteInitPromise = (async () => {
      const client = getPgliteClient();
      await client.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          uid TEXT NOT NULL UNIQUE,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT,
          role TEXT NOT NULL DEFAULT 'pending',
          full_name TEXT NOT NULL DEFAULT '',
          avatar_url TEXT,
          phone TEXT,
          location TEXT,
          reset_token_hash TEXT,
          reset_token_expires_at TIMESTAMP,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS companies (
          id SERIAL PRIMARY KEY,
          owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          industry TEXT DEFAULT 'Technology',
          size TEXT DEFAULT '50-200 employees',
          website TEXT DEFAULT '',
          headquarters TEXT DEFAULT '',
          description TEXT DEFAULT '',
          logo_initials TEXT DEFAULT 'MT',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS candidates (
          id SERIAL PRIMARY KEY,
          user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL,
          headline TEXT DEFAULT '',
          location TEXT DEFAULT '',
          years_experience INTEGER NOT NULL DEFAULT 0,
          highest_education TEXT DEFAULT '',
          skills JSONB NOT NULL DEFAULT '[]'::jsonb,
          summary TEXT DEFAULT '',
          linkedin_url TEXT DEFAULT '',
          portfolio_url TEXT DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS jobs (
          id SERIAL PRIMARY KEY,
          job_code TEXT NOT NULL UNIQUE,
          company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
          recruiter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          department TEXT DEFAULT 'Engineering',
          description TEXT NOT NULL,
          required_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
          preferred_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
          min_experience_years INTEGER NOT NULL DEFAULT 0,
          education_requirement TEXT NOT NULL DEFAULT 'Bachelor''s Degree',
          salary_min INTEGER,
          salary_max INTEGER,
          salary_currency TEXT NOT NULL DEFAULT 'INR',
          location TEXT NOT NULL,
          work_mode TEXT NOT NULL DEFAULT 'Hybrid',
          employment_type TEXT NOT NULL DEFAULT 'Full-time',
          status TEXT NOT NULL DEFAULT 'open',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS resumes (
          id SERIAL PRIMARY KEY,
          candidate_id INTEGER REFERENCES candidates(id) ON DELETE CASCADE,
          uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL,
          file_content_base64 TEXT NOT NULL,
          extracted_text TEXT NOT NULL,
          parsed_profile JSONB,
          is_primary BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS applications (
          id SERIAL PRIMARY KEY,
          job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
          candidate_id INTEGER NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
          resume_id INTEGER NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
          source TEXT NOT NULL DEFAULT 'candidate_applied',
          stage TEXT NOT NULL DEFAULT 'new',
          cover_letter TEXT DEFAULT '',
          interview_at TIMESTAMP,
          interview_type TEXT,
          interview_location TEXT,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS resume_analysis (
          id SERIAL PRIMARY KEY,
          application_id INTEGER NOT NULL UNIQUE REFERENCES applications(id) ON DELETE CASCADE,
          job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
          resume_id INTEGER NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
          match_score INTEGER NOT NULL,
          score_breakdown JSONB NOT NULL,
          matched_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
          missing_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
          additional_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
          experience_comparison JSONB NOT NULL,
          suitability_explanation TEXT NOT NULL,
          strengths JSONB NOT NULL DEFAULT '[]'::jsonb,
          weaknesses JSONB NOT NULL DEFAULT '[]'::jsonb,
          candidate_improvements JSONB NOT NULL DEFAULT '[]'::jsonb,
          extracted_resume_data JSONB NOT NULL,
          model_used TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
          analyzed_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS saved_jobs (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS recruiter_notes (
          id SERIAL PRIMARY KEY,
          application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
          author_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          note TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'info',
          link_view TEXT,
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
    })();
  }
  return global._pgliteInitPromise;
}

export const db: NodePgDatabase<typeof schema> = useExternalPostgres
  ? drizzle(createPool(), { schema })
  : (drizzlePglite(getPgliteClient(), { schema }) as unknown as NodePgDatabase<
      typeof schema
    >);
