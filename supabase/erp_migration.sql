-- ============================================================
-- Streamline Tech ERP — Incremental Database Migration
-- Run this ONCE in Supabase SQL Editor (safe to re-run)
-- Preserves all existing tables and data.
-- ============================================================

-- ----------------------------------------------------------------
-- 1. ROLE & BRANCH ENHANCEMENTS ON EXISTING TABLES
-- ----------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL;

-- Ensure role allows 'admin', 'staff', 'student'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'profiles' AND constraint_name = 'profiles_role_check'
  ) THEN
    ALTER TABLE public.profiles DROP CONSTRAINT profiles_role_check;
  END IF;
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'staff', 'student'));
EXCEPTION WHEN others THEN
  NULL;
END $$;

ALTER TABLE public.training_centers
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS manager_name text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Ensure both required branches exist
INSERT INTO public.training_centers (name, address, city, phone, is_active)
SELECT 'Nashik Jatra', 'Jatra Road, Nashik, Maharashtra 422001', 'Nashik', '+91 9876543210', true
WHERE NOT EXISTS (
  SELECT 1 FROM public.training_centers WHERE name ILIKE '%Jatra%'
);

INSERT INTO public.training_centers (name, address, city, phone, is_active)
SELECT 'Nashik College Road', 'College Road, Nashik, Maharashtra 422005', 'Nashik', '+91 9876543211', true
WHERE NOT EXISTS (
  SELECT 1 FROM public.training_centers WHERE name ILIKE '%College Road%'
);

-- ----------------------------------------------------------------
-- 2. ADMISSION & ENQUIRY MANAGEMENT
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  subject text,
  message text,
  college_name text,
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Contacted', 'Interested', 'Converted', 'Rejected')),
  notes text,
  converted_student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ----------------------------------------------------------------
-- 3. FEES & PAYMENT MANAGEMENT
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL,
  total_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (total_fee >= 0),
  discount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fee_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_fee_id uuid NOT NULL REFERENCES public.student_fees(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  payment_mode text NOT NULL DEFAULT 'Cash' CHECK (payment_mode IN ('Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque')),
  receipt_number text NOT NULL UNIQUE,
  remarks text,
  recorded_by uuid,
  created_at timestamptz DEFAULT now()
);

-- ----------------------------------------------------------------
-- 4. EXAM & RESULT MANAGEMENT
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL,
  center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL,
  exam_date date NOT NULL DEFAULT CURRENT_DATE,
  max_marks numeric(6,2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  passing_marks numeric(6,2) NOT NULL DEFAULT 40 CHECK (passing_marks >= 0),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.exam_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  marks_obtained numeric(6,2) NOT NULL DEFAULT 0 CHECK (marks_obtained >= 0),
  remarks text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (exam_id, student_id)
);

-- ----------------------------------------------------------------
-- 5. PLACEMENT MANAGEMENT
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL,
  job_role text NOT NULL,
  package_lpa text,
  location text,
  eligibility_criteria text,
  min_attendance numeric(5,2) DEFAULT 0,
  center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL,
  last_date date,
  description text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.placement_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placement_id uuid NOT NULL REFERENCES public.placements(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'Applied' CHECK (status IN ('Applied', 'Shortlisted', 'Selected', 'Rejected')),
  remarks text,
  applied_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (placement_id, student_id)
);

-- ----------------------------------------------------------------
-- 6. HR & STAFF MANAGEMENT
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text,
  designation text NOT NULL,
  center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL,
  joining_date date DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'leave')),
  marked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (staff_id, date)
);

-- ----------------------------------------------------------------
-- 7. INVENTORY MANAGEMENT
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_name text NOT NULL,
  category text,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  center_id uuid REFERENCES public.training_centers(id) ON DELETE SET NULL,
  condition text NOT NULL DEFAULT 'Good' CHECK (condition IN ('New', 'Good', 'Needs Repair', 'Damaged')),
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- ----------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;

-- Grant privileges on public schema & ERP tables so service_role and authenticated RLS work cleanly
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.enquiries, public.student_fees, public.fee_payments,
  public.exams, public.exam_results, public.placements,
  public.placement_applications, public.staff, public.staff_attendance, public.inventory
TO authenticated;
GRANT INSERT ON TABLE public.enquiries TO anon;

-- Non-recursive Admin role helper checking profiles table
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- Service role full access on all ERP tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'enquiries', 'student_fees', 'fee_payments', 'exams', 'exam_results',
    'placements', 'placement_applications', 'staff', 'staff_attendance', 'inventory'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_service_role_all" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%s_service_role_all" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Admin-only RLS policies for staff & staff_attendance (students denied)
DROP POLICY IF EXISTS "staff_admin_all" ON public.staff;
CREATE POLICY "staff_admin_all"
  ON public.staff FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "staff_self_select" ON public.staff;
CREATE POLICY "staff_self_select"
  ON public.staff FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "staff_attendance_admin_all" ON public.staff_attendance;
CREATE POLICY "staff_attendance_admin_all"
  ON public.staff_attendance FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Public enquiry submission
DROP POLICY IF EXISTS "enquiries_public_insert" ON public.enquiries;
CREATE POLICY "enquiries_public_insert"
  ON public.enquiries FOR INSERT TO anon, authenticated
  WITH CHECK (true);

-- Student fee read (own only)
DROP POLICY IF EXISTS "student_fees_select_own" ON public.student_fees;
CREATE POLICY "student_fees_select_own"
  ON public.student_fees FOR SELECT TO authenticated
  USING (student_id IN (SELECT id FROM public.students WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "fee_payments_select_own" ON public.fee_payments;
CREATE POLICY "fee_payments_select_own"
  ON public.fee_payments FOR SELECT TO authenticated
  USING (student_id IN (SELECT id FROM public.students WHERE user_id = auth.uid()));

-- Exams & own exam results
DROP POLICY IF EXISTS "exams_authenticated_read" ON public.exams;
CREATE POLICY "exams_authenticated_read"
  ON public.exams FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "exam_results_select_own" ON public.exam_results;
CREATE POLICY "exam_results_select_own"
  ON public.exam_results FOR SELECT TO authenticated
  USING (student_id IN (SELECT id FROM public.students WHERE user_id = auth.uid()));

-- Active placements & own applications
DROP POLICY IF EXISTS "placements_authenticated_read" ON public.placements;
CREATE POLICY "placements_authenticated_read"
  ON public.placements FOR SELECT TO authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "placement_apps_select_own" ON public.placement_applications;
CREATE POLICY "placement_apps_select_own"
  ON public.placement_applications FOR SELECT TO authenticated
  USING (student_id IN (SELECT id FROM public.students WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "placement_apps_insert_own" ON public.placement_applications;
CREATE POLICY "placement_apps_insert_own"
  ON public.placement_applications FOR INSERT TO authenticated
  WITH CHECK (student_id IN (SELECT id FROM public.students WHERE user_id = auth.uid()));

-- Announcements student read (ensure RLS works cleanly)
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "announcements_service_role_all" ON public.announcements;
CREATE POLICY "announcements_service_role_all"
  ON public.announcements FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "announcements_authenticated_read" ON public.announcements;
CREATE POLICY "announcements_authenticated_read"
  ON public.announcements FOR SELECT TO authenticated USING (is_active = true);

-- ============================================================
-- ERP Migration Complete
-- ============================================================
