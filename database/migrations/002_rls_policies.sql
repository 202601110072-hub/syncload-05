-- SyncLoad — Migration 002: Role-Based Row Level Security (PostgreSQL / Supabase)
-- Enforces strict least-privilege access. Zero unrestricted public access.

-- Helper functions reading server-managed role table (never trust client-provided headers)
CREATE OR REPLACE FUNCTION public.cwr_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_profiles WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.cwr_linked_faculty_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT linked_faculty_id FROM public.user_profiles WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.cwr_linked_student_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT linked_student_id FROM public.user_profiles WHERE user_id = auth.uid();
$$;

-- Enable RLS on every table
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculty ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deadlines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workload_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.optimization_approvals ENABLE ROW LEVEL SECURITY;

-- USER PROFILES: self-read only; only HOD can change roles/bindings
CREATE POLICY "profiles_select_self_or_hod" ON public.user_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.cwr_user_role() = 'hod');

CREATE POLICY "profiles_insert_self_student_only" ON public.user_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND role = 'student'
    AND linked_faculty_id IS NULL
  );

CREATE POLICY "profiles_update_hod_only" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (public.cwr_user_role() = 'hod')
  WITH CHECK (public.cwr_user_role() = 'hod');

-- STUDENTS: HOD & faculty read; student reads only own record; HOD writes
CREATE POLICY "students_select_scoped" ON public.students
  FOR SELECT TO authenticated
  USING (
    public.cwr_user_role() IN ('hod', 'faculty')
    OR id = public.cwr_linked_student_id()
  );

CREATE POLICY "students_write_hod" ON public.students
  FOR ALL TO authenticated
  USING (public.cwr_user_role() = 'hod')
  WITH CHECK (public.cwr_user_role() = 'hod');

-- FACULTY: authenticated users with verified profile read directory; HOD writes
CREATE POLICY "faculty_select_authenticated" ON public.faculty
  FOR SELECT TO authenticated
  USING (public.cwr_user_role() IN ('hod', 'faculty', 'student'));

CREATE POLICY "faculty_write_hod" ON public.faculty
  FOR ALL TO authenticated
  USING (public.cwr_user_role() = 'hod')
  WITH CHECK (public.cwr_user_role() = 'hod');

-- SUBJECTS: authenticated users with verified profile read; HOD writes
CREATE POLICY "subjects_select_authenticated" ON public.subjects
  FOR SELECT TO authenticated
  USING (public.cwr_user_role() IN ('hod', 'faculty', 'student'));

CREATE POLICY "subjects_write_hod" ON public.subjects
  FOR ALL TO authenticated
  USING (public.cwr_user_role() = 'hod')
  WITH CHECK (public.cwr_user_role() = 'hod');

-- ENROLLMENTS: HOD & faculty read; student reads own; HOD writes
CREATE POLICY "enrollments_select_scoped" ON public.enrollments
  FOR SELECT TO authenticated
  USING (
    public.cwr_user_role() IN ('hod', 'faculty')
    OR student_id = public.cwr_linked_student_id()
  );

CREATE POLICY "enrollments_write_hod" ON public.enrollments
  FOR ALL TO authenticated
  USING (public.cwr_user_role() = 'hod')
  WITH CHECK (public.cwr_user_role() = 'hod');

-- ASSIGNMENTS: verified roles read; HOD writes all; faculty manages own assignments only
CREATE POLICY "assignments_select_authenticated" ON public.assignments
  FOR SELECT TO authenticated
  USING (public.cwr_user_role() IN ('hod', 'faculty', 'student'));

CREATE POLICY "assignments_insert_hod_or_own_faculty" ON public.assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.cwr_user_role() = 'hod'
    OR (public.cwr_user_role() = 'faculty' AND faculty_id = public.cwr_linked_faculty_id())
  );

CREATE POLICY "assignments_update_hod_or_own_faculty" ON public.assignments
  FOR UPDATE TO authenticated
  USING (
    public.cwr_user_role() = 'hod'
    OR (public.cwr_user_role() = 'faculty' AND faculty_id = public.cwr_linked_faculty_id())
  )
  WITH CHECK (
    public.cwr_user_role() = 'hod'
    OR (public.cwr_user_role() = 'faculty' AND faculty_id = public.cwr_linked_faculty_id())
  );

CREATE POLICY "assignments_delete_hod_or_own_movable" ON public.assignments
  FOR DELETE TO authenticated
  USING (
    public.cwr_user_role() = 'hod'
    OR (
      public.cwr_user_role() = 'faculty'
      AND faculty_id = public.cwr_linked_faculty_id()
      AND movable = TRUE
    )
  );

-- DEADLINES: verified roles read; HOD writes all; faculty writes for own assignments only
CREATE POLICY "deadlines_select_authenticated" ON public.deadlines
  FOR SELECT TO authenticated
  USING (public.cwr_user_role() IN ('hod', 'faculty', 'student'));

CREATE POLICY "deadlines_write_hod_or_own_faculty" ON public.deadlines
  FOR ALL TO authenticated
  USING (
    public.cwr_user_role() = 'hod'
    OR (
      public.cwr_user_role() = 'faculty'
      AND EXISTS (
        SELECT 1 FROM public.assignments a
        WHERE a.id = deadlines.assignment_id
          AND a.faculty_id = public.cwr_linked_faculty_id()
      )
    )
  )
  WITH CHECK (
    public.cwr_user_role() = 'hod'
    OR (
      public.cwr_user_role() = 'faculty'
      AND EXISTS (
        SELECT 1 FROM public.assignments a
        WHERE a.id = deadlines.assignment_id
          AND a.faculty_id = public.cwr_linked_faculty_id()
      )
    )
  );

-- WORKLOAD_RECORDS: HOD & faculty read; student reads/writes own records only
CREATE POLICY "workload_select_scoped" ON public.workload_records
  FOR SELECT TO authenticated
  USING (
    public.cwr_user_role() IN ('hod', 'faculty')
    OR student_id = public.cwr_linked_student_id()
  );

CREATE POLICY "workload_insert_hod_or_own_student" ON public.workload_records
  FOR INSERT TO authenticated
  WITH CHECK (
    public.cwr_user_role() = 'hod'
    OR (public.cwr_user_role() = 'student' AND student_id = public.cwr_linked_student_id())
  );

CREATE POLICY "workload_update_hod_or_own_student" ON public.workload_records
  FOR UPDATE TO authenticated
  USING (
    public.cwr_user_role() = 'hod'
    OR (public.cwr_user_role() = 'student' AND student_id = public.cwr_linked_student_id())
  )
  WITH CHECK (
    public.cwr_user_role() = 'hod'
    OR (public.cwr_user_role() = 'student' AND student_id = public.cwr_linked_student_id())
  );

-- OPTIMIZATION APPROVALS: HOD & faculty read; immutable insert by HOD only
CREATE POLICY "approvals_select_hod_faculty" ON public.optimization_approvals
  FOR SELECT TO authenticated
  USING (public.cwr_user_role() IN ('hod', 'faculty'));

CREATE POLICY "approvals_insert_hod_only" ON public.optimization_approvals
  FOR INSERT TO authenticated
  WITH CHECK (
    public.cwr_user_role() = 'hod'
    AND approved_by = auth.uid()
  );
