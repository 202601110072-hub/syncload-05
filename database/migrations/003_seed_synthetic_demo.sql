-- SyncLoad — Migration 003: Optional Synthetic Demo Seed (PostgreSQL / Supabase)
-- NOTICE: Synthetic placeholder records ONLY. Never upload real student PII without authorization.

INSERT INTO public.faculty (faculty_code, name, title, department) VALUES
  ('FAC-01', 'Dr. Aarav Kulkarni', 'Professor', 'CSE'),
  ('FAC-02', 'Dr. Priya Nair', 'Associate Professor', 'CSE')
ON CONFLICT (faculty_code) DO NOTHING;

INSERT INTO public.students (student_code, name, department, semester, section) VALUES
  ('STU-01', 'Synthetic Student 01', 'CSE', 5, 'A'),
  ('STU-02', 'Synthetic Student 02', 'CSE', 5, 'A'),
  ('STU-03', 'Synthetic Student 03', 'CSE', 5, 'B')
ON CONFLICT (student_code) DO NOTHING;

INSERT INTO public.subjects (subject_code, subject_name, credits, semester, department, is_elective, elective_group, faculty_id)
SELECT 'CS301', 'Algorithms', 4.0, 5, 'CSE', FALSE, 'core', f.id FROM public.faculty f WHERE f.faculty_code = 'FAC-01'
ON CONFLICT (subject_code) DO NOTHING;

INSERT INTO public.subjects (subject_code, subject_name, credits, semester, department, is_elective, elective_group, faculty_id)
SELECT 'CS302', 'Operating Systems', 4.0, 5, 'CSE', FALSE, 'core', f.id FROM public.faculty f WHERE f.faculty_code = 'FAC-02'
ON CONFLICT (subject_code) DO NOTHING;

INSERT INTO public.enrollments (student_id, subject_id)
SELECT s.id, sub.id
FROM public.students s
CROSS JOIN public.subjects sub
WHERE s.student_code IN ('STU-01', 'STU-02', 'STU-03')
  AND sub.subject_code IN ('CS301', 'CS302')
ON CONFLICT (student_id, subject_id) DO NOTHING;

INSERT INTO public.assignments (assignment_code, subject_id, faculty_id, title, assessment_type, estimated_hours, difficulty, movable, locked_reason)
SELECT 'ASG-01', sub.id, f.id, 'Dynamic Programming Problem Set', 'assignment', 6.00, 4, TRUE, NULL
FROM public.subjects sub JOIN public.faculty f ON f.faculty_code = 'FAC-01'
WHERE sub.subject_code = 'CS301'
ON CONFLICT (assignment_code) DO NOTHING;

INSERT INTO public.assignments (assignment_code, subject_id, faculty_id, title, assessment_type, estimated_hours, difficulty, movable, locked_reason)
SELECT 'ASG-02', sub.id, f.id, 'Virtual Memory Lab Assignment', 'labRecord', 5.00, 3, TRUE, NULL
FROM public.subjects sub JOIN public.faculty f ON f.faculty_code = 'FAC-02'
WHERE sub.subject_code = 'CS302'
ON CONFLICT (assignment_code) DO NOTHING;

INSERT INTO public.deadlines (assignment_id, deadline_date, deadline_type, priority)
SELECT a.id, DATE '2026-09-18', 'hard', 'high' FROM public.assignments a WHERE a.assignment_code = 'ASG-01'
ON CONFLICT (assignment_id) DO NOTHING;

INSERT INTO public.deadlines (assignment_id, deadline_date, deadline_type, priority)
SELECT a.id, DATE '2026-09-19', 'hard', 'high' FROM public.assignments a WHERE a.assignment_code = 'ASG-02'
ON CONFLICT (assignment_id) DO NOTHING;
