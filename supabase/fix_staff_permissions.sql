-- ============================================================
-- Fix Staff Table Permissions, Foreign Keys & RLS Policies
-- Run this in Supabase SQL Editor (safe to re-run)
-- ============================================================

-- 1. Ensure schema & table privileges exist for service_role and authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Allow authenticated role to pass table-level privilege check (RLS enforces row/role access)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_attendance TO authenticated;
REVOKE ALL ON TABLE public.staff FROM anon;
REVOKE ALL ON TABLE public.staff_attendance FROM anon;

-- Also grant service_role & authenticated privileges on all other ERP tables
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.enquiries,
  public.student_fees,
  public.fee_payments,
  public.exams,
  public.exam_results,
  public.placements,
  public.placement_applications,
  public.inventory
TO authenticated;

GRANT INSERT ON TABLE public.enquiries TO anon;

-- 2. Verify/add foreign keys on staff and staff_attendance safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'staff' AND constraint_name = 'staff_user_id_fkey'
  ) THEN
    ALTER TABLE public.staff
      ADD CONSTRAINT staff_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
EXCEPTION WHEN others THEN
  NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'staff_attendance' AND constraint_name = 'staff_attendance_marked_by_fkey'
  ) THEN
    ALTER TABLE public.staff_attendance
      ADD CONSTRAINT staff_attendance_marked_by_fkey
      FOREIGN KEY (marked_by) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
EXCEPTION WHEN others THEN
  NULL;
END $$;

-- 3. Non-recursive SECURITY DEFINER helper to verify Admin role from profiles table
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

-- 4. Enable RLS on staff and staff_attendance (never disable RLS)
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;

-- Drop old policies cleanly
DROP POLICY IF EXISTS "staff_service_role_all" ON public.staff;
DROP POLICY IF EXISTS "staff_admin_select"     ON public.staff;
DROP POLICY IF EXISTS "staff_admin_insert"     ON public.staff;
DROP POLICY IF EXISTS "staff_admin_update"     ON public.staff;
DROP POLICY IF EXISTS "staff_admin_delete"     ON public.staff;
DROP POLICY IF EXISTS "staff_self_select"      ON public.staff;

-- Service role full access
CREATE POLICY "staff_service_role_all"
  ON public.staff
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Authenticated Admin users can SELECT, INSERT, UPDATE, DELETE staff
CREATE POLICY "staff_admin_select"
  ON public.staff
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "staff_admin_insert"
  ON public.staff
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "staff_admin_update"
  ON public.staff
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "staff_admin_delete"
  ON public.staff
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- Staff member can read only their own staff record (students have no access)
CREATE POLICY "staff_self_select"
  ON public.staff
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Staff attendance policies (Admin only + service_role)
DROP POLICY IF EXISTS "staff_attendance_service_role_all" ON public.staff_attendance;
DROP POLICY IF EXISTS "staff_attendance_admin_all"        ON public.staff_attendance;

CREATE POLICY "staff_attendance_service_role_all"
  ON public.staff_attendance
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "staff_attendance_admin_all"
  ON public.staff_attendance
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
