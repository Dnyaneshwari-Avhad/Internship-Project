const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, isAuthorizedAdminEmail } = require('../middleware/auth');

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ---- STAFF CRUD (Admin Only) ----
router.get('/', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { center_id, status, search } = req.query;
        let query = supabase
            .from('staff')
            .select(`
                *,
                training_centers(name)
            `)
            .order('created_at', { ascending: false });

        if (center_id) query = query.eq('center_id', center_id);
        if (status) query = query.eq('status', status);
        if (search) {
            query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,designation.ilike.%${search}%`);
        }

        const { data, error } = await query;
        if (error) return res.status(400).json({ error: error.message });
        res.json(data || []);
    } catch (err) {
        console.error('Get staff error:', err);
        res.status(500).json({ error: 'Failed to fetch staff records' });
    }
});

router.post('/', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { full_name, email, phone, designation, center_id, joining_date, status, password } = req.body;
        if (!full_name || !email || !designation) {
            return res.status(400).json({ error: 'Name, email and designation are required' });
        }

        const cleanEmail = email.trim().toLowerCase();
        if (!isValidEmail(cleanEmail)) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }

        if (password && String(password).length < 8) {
            return res.status(400).json({ error: 'Initial staff password must be at least 8 characters' });
        }

        // Prevent duplicate staff entry
        const { data: existingStaff } = await supabase
            .from('staff')
            .select('id')
            .eq('email', cleanEmail)
            .maybeSingle();

        if (existingStaff) {
            return res.status(409).json({ error: 'A staff member with this email already exists' });
        }

        // Link existing Auth/Profile user or securely create one via Service Role Key if password supplied
        let linkedUserId = null;
        const { data: existingProfile } = await supabase
            .from('profiles')
            .select('id')
            .eq('email', cleanEmail)
            .maybeSingle();

        if (existingProfile) {
            linkedUserId = existingProfile.id;
        } else if (password) {
            const { data: createdAuth, error: authErr } = await supabase.auth.admin.createUser({
                email: cleanEmail,
                password: String(password),
                email_confirm: true,
                user_metadata: { full_name: full_name.trim() }
            });
            if (authErr || !createdAuth || !createdAuth.user) {
                return res.status(400).json({
                    error: authErr ? authErr.message : 'Failed to create staff login account'
                });
            }
            linkedUserId = createdAuth.user.id;
        }

        const staffStatus = status === 'inactive' ? 'inactive' : 'active';
        const { data, error } = await supabase
            .from('staff')
            .insert({
                user_id: linkedUserId,
                full_name: full_name.trim(),
                email: cleanEmail,
                phone: phone ? phone.trim() : null,
                designation: designation.trim(),
                center_id: center_id || null,
                joining_date: joining_date || new Date().toISOString().split('T')[0],
                status: staffStatus
            })
            .select(`*, training_centers(name)`)
            .single();

        if (error) {
            if (error.message && error.message.toLowerCase().includes('permission denied')) {
                return res.status(403).json({
                    error: 'Permission denied for table staff. Run supabase/fix_staff_permissions.sql in Supabase SQL Editor.'
                });
            }
            return res.status(400).json({ error: error.message });
        }

        // Sync profiles.role if a user account exists (never downgrade configured Admin emails)
        if (linkedUserId && !isAuthorizedAdminEmail(cleanEmail)) {
            const syncedRole = staffStatus === 'active' ? 'staff' : 'student';
            await supabase
                .from('profiles')
                .upsert({
                    id: linkedUserId,
                    full_name: full_name.trim(),
                    email: cleanEmail,
                    phone: phone ? phone.trim() : null,
                    role: syncedRole,
                    center_id: syncedRole === 'staff' ? (center_id || null) : null,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'id' });
        }

        res.status(201).json(data);
    } catch (err) {
        console.error('Create staff error:', err);
        res.status(500).json({ error: 'Failed to add staff member' });
    }
});

router.put('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { full_name, email, phone, designation, center_id, joining_date, status } = req.body;
        if (!full_name || !email || !designation) {
            return res.status(400).json({ error: 'Name, email and designation are required' });
        }

        const cleanEmail = email.trim().toLowerCase();
        if (!isValidEmail(cleanEmail)) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }

        const staffStatus = status === 'inactive' ? 'inactive' : 'active';

        // Find linked profile if any
        const { data: existingProfile } = await supabase
            .from('profiles')
            .select('id')
            .eq('email', cleanEmail)
            .maybeSingle();

        const updatePayload = {
            full_name: full_name.trim(),
            email: cleanEmail,
            phone: phone ? phone.trim() : null,
            designation: designation.trim(),
            center_id: center_id || null,
            joining_date: joining_date || null,
            status: staffStatus,
            updated_at: new Date().toISOString()
        };
        if (existingProfile) {
            updatePayload.user_id = existingProfile.id;
        }

        const { data, error } = await supabase
            .from('staff')
            .update(updatePayload)
            .eq('id', req.params.id)
            .select(`*, training_centers(name)`)
            .single();

        if (error) return res.status(400).json({ error: error.message });

        if (!isAuthorizedAdminEmail(cleanEmail)) {
            const syncedRole = staffStatus === 'active' ? 'staff' : 'student';
            await supabase
                .from('profiles')
                .update({
                    full_name: full_name.trim(),
                    role: syncedRole,
                    center_id: syncedRole === 'staff' ? (center_id || null) : null,
                    updated_at: new Date().toISOString()
                })
                .eq('email', cleanEmail);
        }

        res.json(data);
    } catch (err) {
        console.error('Update staff error:', err);
        res.status(500).json({ error: 'Failed to update staff member' });
    }
});

router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { data: target } = await supabase
            .from('staff')
            .select('id, email')
            .eq('id', req.params.id)
            .maybeSingle();

        const { error } = await supabase
            .from('staff')
            .delete()
            .eq('id', req.params.id);

        if (error) return res.status(400).json({ error: error.message });

        if (target && target.email && !isAuthorizedAdminEmail(target.email)) {
            await supabase
                .from('profiles')
                .update({
                    role: 'student',
                    center_id: null,
                    updated_at: new Date().toISOString()
                })
                .eq('email', target.email.trim().toLowerCase());
        }

        res.json({ message: 'Staff record deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete staff member' });
    }
});

// ---- STAFF ATTENDANCE (Admin Only) ----
router.get('/attendance', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { date, center_id } = req.query;
        const targetDate = date || new Date().toISOString().split('T')[0];

        let staffQuery = supabase
            .from('staff')
            .select('id, full_name, email, designation, center_id, training_centers(name)')
            .eq('status', 'active')
            .order('full_name');

        if (center_id) staffQuery = staffQuery.eq('center_id', center_id);

        const [{ data: staffList, error: sErr }, { data: attRows }] = await Promise.all([
            staffQuery,
            supabase.from('staff_attendance').select('staff_id, status').eq('date', targetDate)
        ]);

        if (sErr) return res.status(400).json({ error: sErr.message });

        const attMap = {};
        (attRows || []).forEach(r => { attMap[r.staff_id] = r.status; });

        const result = (staffList || []).map(st => ({
            ...st,
            date: targetDate,
            attendance_status: attMap[st.id] || null
        }));

        res.json(result);
    } catch (err) {
        console.error('Staff attendance error:', err);
        res.status(500).json({ error: 'Failed to load staff attendance' });
    }
});

router.post('/attendance', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { records } = req.body;
        if (!records || !Array.isArray(records) || records.length === 0) {
            return res.status(400).json({ error: 'Attendance records are required' });
        }

        const payload = records.map(r => ({
            staff_id: r.staff_id,
            date: r.date || new Date().toISOString().split('T')[0],
            status: r.status,
            marked_by: req.user.id
        }));

        const { data, error } = await supabase
            .from('staff_attendance')
            .upsert(payload, { onConflict: 'staff_id,date' })
            .select();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Save staff attendance error:', err);
        res.status(500).json({ error: 'Failed to save staff attendance' });
    }
});

// ---- ROLE MANAGEMENT (Admin Only) ----
router.get('/roles', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('id, full_name, email, role, center_id, training_centers(name), updated_at')
            .order('updated_at', { ascending: false });

        if (error) return res.status(400).json({ error: error.message });

        const sanitized = (data || []).map(p => {
            const isSuperAdmin = isAuthorizedAdminEmail(p.email);
            let effectiveRole = 'student';
            if (isSuperAdmin) effectiveRole = 'admin';
            else if (p.role === 'staff') effectiveRole = 'staff';
            return {
                ...p,
                role: effectiveRole,
                is_super_admin: isSuperAdmin
            };
        });

        res.json(sanitized);
    } catch (err) {
        console.error('Get roles error:', err);
        res.status(500).json({ error: 'Failed to fetch user roles' });
    }
});

router.put('/roles/:userId', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { role, center_id } = req.body;
        if (!role || !['staff', 'student'].includes(role)) {
            return res.status(400).json({ error: 'Role must be either staff or student' });
        }

        const { data: target, error: fetchErr } = await supabase
            .from('profiles')
            .select('id, email')
            .eq('id', req.params.userId)
            .single();

        if (fetchErr || !target) {
            return res.status(404).json({ error: 'User profile not found' });
        }

        if (isAuthorizedAdminEmail(target.email)) {
            return res.status(403).json({ error: 'Superuser Admin role cannot be modified' });
        }

        const { data, error } = await supabase
            .from('profiles')
            .update({
                role,
                center_id: role === 'staff' ? (center_id || null) : null,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.userId)
            .select('id, full_name, email, role, center_id, training_centers(name)')
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        console.error('Update role error:', err);
        res.status(500).json({ error: 'Failed to update user role' });
    }
});

module.exports = router;
