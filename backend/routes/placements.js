const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, staffOrAdmin } = require('../middleware/auth');

const VALID_APP_STATUSES = ['Applied', 'Shortlisted', 'Selected', 'Rejected'];

// Get placement opportunities (students see active + own application status; staff/admin see all + counts)
router.get('/', authMiddleware, async (req, res) => {
    try {
        const { center_id, active_only } = req.query;
        let query = supabase
            .from('placements')
            .select(`
                *,
                training_centers(name)
            `)
            .order('created_at', { ascending: false });

        if (req.user.profile.role === 'student' || active_only === 'true') {
            query = query.eq('is_active', true);
        }
        if (center_id) {
            query = query.eq('center_id', center_id);
        }

        const { data: placements, error } = await query;
        if (error) return res.status(400).json({ error: error.message });

        if (req.user.profile.role === 'student') {
            const { data: student } = await supabase
                .from('students')
                .select('id, center_id')
                .eq('user_id', req.user.id)
                .maybeSingle();

            let myAppsMap = {};
            if (student) {
                const { data: apps } = await supabase
                    .from('placement_applications')
                    .select('placement_id, status, applied_at')
                    .eq('student_id', student.id);

                (apps || []).forEach(a => {
                    myAppsMap[a.placement_id] = a;
                });
            }

            const result = (placements || []).map(p => ({
                ...p,
                my_application: myAppsMap[p.id] || null
            }));
            return res.json(result);
        }

        // Staff/Admin: include applicant counts
        const { data: allApps } = await supabase
            .from('placement_applications')
            .select('placement_id, status');

        const countsMap = {};
        (allApps || []).forEach(a => {
            if (!countsMap[a.placement_id]) {
                countsMap[a.placement_id] = { total: 0, selected: 0 };
            }
            countsMap[a.placement_id].total += 1;
            if (a.status === 'Selected') countsMap[a.placement_id].selected += 1;
        });

        const enriched = (placements || []).map(p => ({
            ...p,
            applicant_count: countsMap[p.id] ? countsMap[p.id].total : 0,
            selected_count: countsMap[p.id] ? countsMap[p.id].selected : 0
        }));

        res.json(enriched);
    } catch (err) {
        console.error('Get placements error:', err);
        res.status(500).json({ error: 'Failed to fetch placement opportunities' });
    }
});

// Get placement applications (student: own; staff/admin: all with filters)
router.get('/applications', authMiddleware, async (req, res) => {
    try {
        const { placement_id, status, center_id } = req.query;
        let query = supabase
            .from('placement_applications')
            .select(`
                *,
                placements(id, company_name, job_role, package_lpa, location),
                students(id, full_name, email, phone, college_name, center_id, courses(name), training_centers(name))
            `)
            .order('applied_at', { ascending: false });

        if (placement_id) query = query.eq('placement_id', placement_id);
        if (status) query = query.eq('status', status);

        if (req.user.profile.role === 'student') {
            const { data: student } = await supabase
                .from('students')
                .select('id')
                .eq('user_id', req.user.id)
                .maybeSingle();

            if (!student) return res.json([]);
            query = query.eq('student_id', student.id);
        }

        const { data, error } = await query;
        if (error) return res.status(400).json({ error: error.message });

        let result = data || [];
        if (center_id && req.user.profile.role !== 'student') {
            result = result.filter(a => a.students && a.students.center_id === center_id);
        }

        res.json(result);
    } catch (err) {
        console.error('Get applications error:', err);
        res.status(500).json({ error: 'Failed to fetch placement applications' });
    }
});

// Staff/Admin: create placement opportunity
router.post('/', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const {
            company_name, job_role, package_lpa, location,
            eligibility_criteria, min_attendance, center_id, last_date, description, is_active
        } = req.body;

        if (!company_name || !job_role) {
            return res.status(400).json({ error: 'Company name and job role are required' });
        }

        const { data, error } = await supabase
            .from('placements')
            .insert({
                company_name: company_name.trim(),
                job_role: job_role.trim(),
                package_lpa: package_lpa || null,
                location: location || null,
                eligibility_criteria: eligibility_criteria || null,
                min_attendance: Number(min_attendance || 0),
                center_id: center_id || null,
                last_date: last_date || null,
                description: description || null,
                is_active: is_active !== undefined ? Boolean(is_active) : true
            })
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Create placement error:', err);
        res.status(500).json({ error: 'Failed to create placement opportunity' });
    }
});

// Staff/Admin: update placement opportunity
router.put('/:id', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const {
            company_name, job_role, package_lpa, location,
            eligibility_criteria, min_attendance, center_id, last_date, description, is_active
        } = req.body;

        if (!company_name || !job_role) {
            return res.status(400).json({ error: 'Company name and job role are required' });
        }

        const { data, error } = await supabase
            .from('placements')
            .update({
                company_name: company_name.trim(),
                job_role: job_role.trim(),
                package_lpa: package_lpa || null,
                location: location || null,
                eligibility_criteria: eligibility_criteria || null,
                min_attendance: Number(min_attendance || 0),
                center_id: center_id || null,
                last_date: last_date || null,
                description: description || null,
                is_active: is_active !== undefined ? Boolean(is_active) : true,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: 'Failed to update placement opportunity' });
    }
});

// Admin only: delete placement opportunity
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { error } = await supabase
            .from('placements')
            .delete()
            .eq('id', req.params.id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: 'Placement deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete placement' });
    }
});

// Student (or Staff/Admin on behalf): apply for a placement opportunity
router.post('/:id/apply', authMiddleware, async (req, res) => {
    try {
        let studentId = req.body.student_id;

        if (req.user.profile.role === 'student') {
            const { data: student } = await supabase
                .from('students')
                .select('id, status')
                .eq('user_id', req.user.id)
                .maybeSingle();

            if (!student) {
                return res.status(404).json({ error: 'Student profile not found. Complete your profile first.' });
            }
            studentId = student.id;
        }

        if (!studentId) {
            return res.status(400).json({ error: 'Student ID is required' });
        }

        const { data: placement, error: pErr } = await supabase
            .from('placements')
            .select('*')
            .eq('id', req.params.id)
            .single();

        if (pErr || !placement || placement.is_active === false) {
            return res.status(404).json({ error: 'Placement opportunity is no longer active' });
        }

        // Check duplicate application
        const { data: existing } = await supabase
            .from('placement_applications')
            .select('id')
            .eq('placement_id', placement.id)
            .eq('student_id', studentId)
            .maybeSingle();

        if (existing) {
            return res.status(409).json({ error: 'You have already applied for this opportunity' });
        }

        // Check minimum attendance requirement if set
        if (Number(placement.min_attendance || 0) > 0 && req.user.profile.role === 'student') {
            const { data: attRows } = await supabase
                .from('attendance')
                .select('status')
                .eq('student_id', studentId);

            const total = (attRows || []).length;
            const present = (attRows || []).filter(a => a.status === 'present').length;
            const pct = total > 0 ? Math.round((present / total) * 100) : 0;

            if (pct < Number(placement.min_attendance)) {
                return res.status(400).json({
                    error: `Minimum ${placement.min_attendance}% attendance required (your attendance is ${pct}%).`
                });
            }
        }

        const { data, error } = await supabase
            .from('placement_applications')
            .insert({
                placement_id: placement.id,
                student_id: studentId,
                status: 'Applied'
            })
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Apply placement error:', err);
        res.status(500).json({ error: 'Failed to submit application' });
    }
});

// Staff/Admin: update application status (Applied, Shortlisted, Selected, Rejected)
router.put('/applications/:appId', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { status, remarks } = req.body;
        if (!status || !VALID_APP_STATUSES.includes(status)) {
            return res.status(400).json({ error: 'Invalid application status' });
        }

        const { data, error } = await supabase
            .from('placement_applications')
            .update({
                status,
                remarks: remarks !== undefined ? remarks : null,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.appId)
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: 'Failed to update application status' });
    }
});

module.exports = router;
