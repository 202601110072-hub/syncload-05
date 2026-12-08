-- SyncLoad — Migration 001: Initial Relational Schema (PostgreSQL / Supabase)
-- Run in order: 001_initial_schema.sql -> 002_rls_policies.sql -> (optional) 003_seed_synthetic_demo.sql
-- Safe to run on PostgreSQL 15+ / Supabase managed Postgres.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Students
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  department VARCHAR(60) NOT NULL,
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 12),
  section VARCHAR(24) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT students_code_format CHECK (student_code ~ '^[A-Za-z0-9_-]+$')
);

CREATE INDEX IF NOT EXISTS idx_students_dept_sem_sec
  ON public.students (department, semester, section);

-- 2. Faculty
CREATE TABLE IF NOT EXISTS public.faculty (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  faculty_code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  title VARCHAR(80) NOT NULL DEFAULT 'Faculty',
  department VARCHAR(60) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT faculty_code_format CHECK (faculty_code ~ '^[A-Za-z0-9_-]+$')
);

CREATE INDEX IF NOT EXISTS idx_faculty_department
  ON public.faculty (department);

-- 3. Subjects
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code VARCHAR(40) NOT NULL UNIQUE,
  subject_name VARCHAR(140) NOT NULL,
  credits NUMERIC(4,1) NOT NULL CHECK (credits > 0 AND credits <= 12),
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 12),
  department VARCHAR(60) NOT NULL,
  is_elective BOOLEAN NOT NULL DEFAULT FALSE,
  elective_group VARCHAR(12) NOT NULL DEFAULT 'core' CHECK (elective_group IN ('core', 'dept', 'open')),
  faculty_id UUID REFERENCES public.faculty(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT subjects_code_format CHECK (subject_code ~ '^[A-Za-z0-9_-]+$')
);

CREATE INDEX IF NOT EXISTS idx_subjects_dept_sem
  ON public.subjects (department, semester);
CREATE INDEX IF NOT EXISTS idx_subjects_faculty_id
  ON public.subjects (faculty_id);

-- 4. Enrollments (many-to-many Student <-> Subject, duplicate-safe)
CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_enrollment_student_subject UNIQUE (student_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_student
  ON public.enrollments (student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_subject
  ON public.enrollments (subject_id);

-- 5. Assignments
CREATE TABLE IF NOT EXISTS public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_code VARCHAR(40) NOT NULL UNIQUE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  faculty_id UUID NOT NULL REFERENCES public.faculty(id) ON DELETE RESTRICT,
  title VARCHAR(160) NOT NULL,
  assessment_type VARCHAR(20) NOT NULL CHECK (
    assessment_type IN ('assignment', 'labRecord', 'project', 'quiz', 'exam')
  ),
  estimated_hours NUMERIC(5,2) NOT NULL CHECK (estimated_hours > 0 AND estimated_hours <= 200),
  difficulty SMALLINT NOT NULL DEFAULT 3 CHECK (difficulty BETWEEN 1 AND 5),
  movable BOOLEAN NOT NULL DEFAULT TRUE,
  locked_reason VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT assignments_code_format CHECK (assignment_code ~ '^[A-Za-z0-9_-]+$')
);

CREATE INDEX IF NOT EXISTS idx_assignments_subject
  ON public.assignments (subject_id);
CREATE INDEX IF NOT EXISTS idx_assignments_faculty
  ON public.assignments (faculty_id);
CREATE INDEX IF NOT EXISTS idx_assignments_type
  ON public.assignments (assessment_type);

-- 6. Deadlines (1 active schedule row per assignment by default)
CREATE TABLE IF NOT EXISTS public.deadlines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  deadline_date DATE NOT NULL,
  deadline_type VARCHAR(20) NOT NULL DEFAULT 'hard' CHECK (
    deadline_type IN ('soft', 'hard', 'milestone', 'exam')
  ),
  priority VARCHAR(16) NOT NULL DEFAULT 'medium' CHECK (
    priority IN ('low', 'medium', 'high', 'critical')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_deadline_assignment UNIQUE (assignment_id)
);

CREATE INDEX IF NOT EXISTS idx_deadlines_date
  ON public.deadlines (deadline_date);
CREATE INDEX IF NOT EXISTS idx_deadlines_priority
  ON public.deadlines (priority);

-- 7. Workload_Records (per-student tracking + actual completion hours for calibration)
CREATE TABLE IF NOT EXISTS public.workload_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  estimated_hours NUMERIC(5,2) NOT NULL CHECK (estimated_hours >= 0 AND estimated_hours <= 200),
  actual_hours NUMERIC(5,2) CHECK (actual_hours IS NULL OR (actual_hours > 0 AND actual_hours <= 200)),
  completion_status VARCHAR(20) NOT NULL DEFAULT 'not_started' CHECK (
    completion_status IN ('not_started', 'in_progress', 'completed')
  ),
  week_number SMALLINT NOT NULL CHECK (week_number BETWEEN 1 AND 26),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_workload_student_assignment UNIQUE (student_id, assignment_id)
);

CREATE INDEX IF NOT EXISTS idx_workload_student_week
  ON public.workload_records (student_id, week_number);
CREATE INDEX IF NOT EXISTS idx_workload_assignment
  ON public.workload_records (assignment_id);

-- 8. Application Role Bindings (maps authenticated user UUID to verified role)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role VARCHAR(16) NOT NULL DEFAULT 'student' CHECK (role IN ('hod', 'faculty', 'student')),
  linked_faculty_id UUID REFERENCES public.faculty(id) ON DELETE SET NULL,
  linked_student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  department VARCHAR(60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Human-Approved Flatten Peaks Audit Log
CREATE TABLE IF NOT EXISTS public.optimization_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  approved_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  move_count SMALLINT NOT NULL CHECK (move_count >= 1),
  before_peak_hours NUMERIC(5,2) NOT NULL,
  after_peak_hours NUMERIC(5,2) NOT NULL,
  before_student_weeks_over INTEGER NOT NULL,
  after_student_weeks_over INTEGER NOT NULL,
  summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 1000),
  moves_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
