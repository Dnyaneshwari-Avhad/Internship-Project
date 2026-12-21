const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, staffOrAdmin } = require('../middleware/auth');

// Get dashboard statistics
router.get('/stats', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const today = new Date().toISOString().split('T')[0];

        const [studentsRes, activeRes, batchesRes, attendanceRes, coursesRes, aptitudeRes] = await Promise.all([
            supabase.from('students').select('id', { count: 'exact' }),
            supabase.from('students').select('id', { count: 'exact' }).eq('status', 'active'),
            supabase.from('batches').select('id', { count: 'exact' }).eq('is_active', true),
            supabase.from('attendance').select('id', { count: 'exact' }).eq('date', today).eq('status', 'present'),
            supabase.from('courses').select('id', { count: 'exact' }).eq('is_active', true),
            supabase.from('aptitude_progress').select('completed_lectures, total_lectures')
        ]);

        // Calculate aptitude completion
        let totalLectures = 0;
        let completedLectures = 0;
        if (aptitudeRes.data) {
            aptitudeRes.data.forEach(a => {
                totalLectures += a.total_lectures;
                completedLectures += a.completed_lectures;
            });
        }

        res.json({
            total_students: studentsRes.data ? studentsRes.data.length : 0,
            active_students: activeRes.data ? activeRes.data.length : 0,
            total_batches: batchesRes.data ? batchesRes.data.length : 0,
            today_attendance: attendanceRes.data ? attendanceRes.data.length : 0,
            total_courses: coursesRes.data ? coursesRes.data.length : 0,
            aptitude_completed: completedLectures,
            aptitude_total: totalLectures
        });
    } catch (err) {
        console.error('Dashboard stats error:', err);
        res.status(500).json({ error: 'Failed to fetch dashboard statistics' });
    }
});

// Get attendance chart data (last 7 days)
router.get('/attendance-chart', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            days.push(d.toISOString().split('T')[0]);
        }

        const chartData = [];
        for (const day of days) {
            const { data: present } = await supabase
                .from('attendance')
                .select('id', { count: 'exact' })
                .eq('date', day)
                .eq('status', 'present');

            const { data: absent } = await supabase
                .from('attendance')
                .select('id', { count: 'exact' })
                .eq('date', day)
                .eq('status', 'absent');

            chartData.push({
                date: day,
                present: present ? present.length : 0,
                absent: absent ? absent.length : 0
            });
        }

        res.json(chartData);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch chart data' });
    }
});

// Get center-wise stats
router.get('/center-stats', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { data: centers } = await supabase
            .from('training_centers')
            .select('id, name');

        const stats = [];
        for (const center of centers || []) {
            const { data: students } = await supabase
                .from('students')
                .select('id', { count: 'exact' })
                .eq('center_id', center.id)
                .eq('status', 'active');

            const { data: batches } = await supabase
                .from('batches')
                .select('id', { count: 'exact' })
                .eq('center_id', center.id)
                .eq('is_active', true);

            stats.push({
                center_id: center.id,
                center_name: center.name,
                active_students: students ? students.length : 0,
                active_batches: batches ? batches.length : 0
            });
        }

        res.json(stats);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch center stats' });
    }
});

// Get comprehensive ERP reports (filterable by branch and date range)
router.get('/reports', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { center_id, start_date, end_date } = req.query;

        const [
            centersRes,
            studentsRes,
            enquiriesRes,
            feesRes,
            paymentsRes,
            attendanceRes,
            placementsRes,
            appsRes,
            staffRes
        ] = await Promise.all([
            supabase.from('training_centers').select('id, name').order('name'),
            supabase.from('students').select('id, center_id, status, joining_date'),
            supabase.from('enquiries').select('id, center_id, status, created_at'),
            supabase.from('student_fees').select('id, student_id, center_id, total_fee, discount'),
            supabase.from('fee_payments').select('id, student_id, student_fee_id, amount, payment_date'),
            supabase.from('attendance').select('id, student_id, date, status, students(center_id)'),
            supabase.from('placements').select('id, center_id, is_active'),
            supabase.from('placement_applications').select('id, status, applied_at, students(center_id)'),
            supabase.from('staff').select('id, center_id, status')
        ]);

        const centers = centersRes.data || [];
        let students = studentsRes.data || [];
        let enquiries = enquiriesRes.data || [];
        let fees = feesRes.data || [];
        let payments = paymentsRes.data || [];
        let attendance = attendanceRes.data || [];
        let placements = placementsRes.data || [];
        let apps = appsRes.data || [];
        let staff = staffRes.data || [];

        const inDateRange = (dateStr) => {
            if (!dateStr) return true;
            const d = String(dateStr).slice(0, 10);
            if (start_date && d < start_date) return false;
            if (end_date && d > end_date) return false;
            return true;
        };

        // Map student -> center_id for payments/attendance filtering
        const studentCenterMap = {};
        students.forEach(s => { studentCenterMap[s.id] = s.center_id; });

        if (center_id) {
            students = students.filter(s => s.center_id === center_id);
            enquiries = enquiries.filter(e => e.center_id === center_id);
            fees = fees.filter(f => (f.center_id || studentCenterMap[f.student_id]) === center_id);
            payments = payments.filter(p => studentCenterMap[p.student_id] === center_id);
            attendance = attendance.filter(a => (a.students ? a.students.center_id : studentCenterMap[a.student_id]) === center_id);
            placements = placements.filter(pl => !pl.center_id || pl.center_id === center_id);
            apps = apps.filter(ap => (ap.students ? ap.students.center_id : null) === center_id);
            staff = staff.filter(st => st.center_id === center_id);
        }

        if (start_date || end_date) {
            enquiries = enquiries.filter(e => inDateRange(e.created_at));
            payments = payments.filter(p => inDateRange(p.payment_date));
            attendance = attendance.filter(a => inDateRange(a.date));
            apps = apps.filter(ap => inDateRange(ap.applied_at));
        }

        const totalNetFees = fees.reduce((sum, f) => sum + Math.max(0, Number(f.total_fee || 0) - Number(f.discount || 0)), 0);
        const totalCollected = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const allPaymentsForFilteredFees = (paymentsRes.data || []).filter(p =>
            fees.some(f => f.id === p.student_fee_id)
        );
        const totalCollectedAllTime = allPaymentsForFilteredFees.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const pendingFees = Math.max(0, totalNetFees - totalCollectedAllTime);

        const attTotal = attendance.length;
        const attPresent = attendance.filter(a => a.status === 'present').length;
        const attendanceRate = attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 0;

        // Branch-wise comparison
        const branchComparison = centers.map(c => {
            const bStudents = (studentsRes.data || []).filter(s => s.center_id === c.id);
            const bEnquiries = (enquiriesRes.data || []).filter(e => e.center_id === c.id && inDateRange(e.created_at));
            const bFees = (feesRes.data || []).filter(f => (f.center_id || studentCenterMap[f.student_id]) === c.id);
            const bFeeIds = new Set(bFees.map(f => f.id));
            const bPayments = (paymentsRes.data || []).filter(p => bFeeIds.has(p.student_fee_id));
            const bRangePayments = bPayments.filter(p => inDateRange(p.payment_date));

            const bNet = bFees.reduce((s, f) => s + Math.max(0, Number(f.total_fee || 0) - Number(f.discount || 0)), 0);
            const bPaidAll = bPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
            const bCollected = bRangePayments.reduce((s, p) => s + Number(p.amount || 0), 0);
            const bPending = Math.max(0, bNet - bPaidAll);
            const bStaff = (staffRes.data || []).filter(st => st.center_id === c.id && st.status === 'active');

            return {
                center_id: c.id,
                center_name: c.name,
                total_students: bStudents.length,
                active_students: bStudents.filter(s => s.status === 'active').length,
                total_enquiries: bEnquiries.length,
                fees_collected: bCollected,
                pending_fees: bPending,
                staff_count: bStaff.length
            };
        });

        // Attendance trend grouped by date (last 10 distinct dates in range)
        const dateMap = {};
        attendance.forEach(a => {
            if (!dateMap[a.date]) dateMap[a.date] = { date: a.date, present: 0, absent: 0 };
            if (a.status === 'present') dateMap[a.date].present += 1;
            else dateMap[a.date].absent += 1;
        });
        const attendanceTrend = Object.values(dateMap)
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-14);

        // Enquiry status breakdown
        const enquiryStats = { New: 0, Contacted: 0, Interested: 0, Converted: 0, Rejected: 0 };
        enquiries.forEach(e => {
            if (enquiryStats[e.status] !== undefined) enquiryStats[e.status] += 1;
        });

        // Placement status breakdown
        const placementStats = { Applied: 0, Shortlisted: 0, Selected: 0, Rejected: 0 };
        apps.forEach(a => {
            if (placementStats[a.status] !== undefined) placementStats[a.status] += 1;
        });

        res.json({
            summary: {
                total_students: students.length,
                active_students: students.filter(s => s.status === 'active').length,
                total_enquiries: enquiries.length,
                converted_enquiries: enquiryStats.Converted,
                fees_collected: totalCollected,
                pending_fees: pendingFees,
                attendance_rate: attendanceRate,
                total_placements: placements.length,
                selected_placements: placementStats.Selected,
                total_staff: staff.filter(st => st.status === 'active').length
            },
            branch_comparison: branchComparison,
            attendance_trend: attendanceTrend,
            enquiry_stats: enquiryStats,
            placement_stats: placementStats
        });
    } catch (err) {
        console.error('Reports error:', err);
        res.status(500).json({ error: 'Failed to generate reports' });
    }
});

module.exports = router;
