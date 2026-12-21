const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, staffOrAdmin } = require('../middleware/auth');

const DEFAULT_CENTERS = [
    {
        name: 'Nashik Jatra',
        address: 'Jatra Road, Nashik, Maharashtra 422001',
        city: 'Nashik',
        phone: '+91 9876543210',
        is_active: true
    },
    {
        name: 'Nashik College Road',
        address: 'College Road, Nashik, Maharashtra 422005',
        city: 'Nashik',
        phone: '+91 9876543211',
        is_active: true
    }
];

// Public: get active training centers (for signup/contact dropdowns)
router.get('/', async (req, res) => {
    try {
        const includeInactive = req.query.all === 'true';
        const { data, error } = await supabase
            .from('training_centers')
            .select('*')
            .order('name');

        if (error) return res.status(400).json({ error: error.message });

        if (!data || data.length === 0) {
            const { data: seeded, error: seedError } = await supabase
                .from('training_centers')
                .insert(DEFAULT_CENTERS)
                .select();

            if (!seedError && seeded) {
                return res.json(seeded);
            }
        }

        const result = includeInactive ? (data || []) : (data || []).filter(c => c.is_active !== false);
        res.json(result);
    } catch (err) {
        console.error('Centers error:', err);
        res.status(500).json({ error: 'Failed to fetch training centers' });
    }
});

// Staff/Admin: get detailed branch summary with students, batches, and staff counts
router.get('/details', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const [centersRes, studentsRes, batchesRes, staffRes] = await Promise.all([
            supabase.from('training_centers').select('*').order('name'),
            supabase.from('students').select('id, center_id, status'),
            supabase.from('batches').select('id, center_id, is_active'),
            supabase.from('staff').select('id, center_id, status')
        ]);

        if (centersRes.error) return res.status(400).json({ error: centersRes.error.message });

        const students = studentsRes.data || [];
        const batches = batchesRes.data || [];
        const staff = staffRes.data || [];

        const detailed = (centersRes.data || []).map(center => {
            const branchStudents = students.filter(s => s.center_id === center.id);
            const branchBatches = batches.filter(b => b.center_id === center.id);
            const branchStaff = staff.filter(st => st.center_id === center.id);

            return {
                ...center,
                total_students: branchStudents.length,
                active_students: branchStudents.filter(s => s.status === 'active').length,
                total_batches: branchBatches.length,
                active_batches: branchBatches.filter(b => b.is_active !== false).length,
                total_staff: branchStaff.length
            };
        });

        res.json(detailed);
    } catch (err) {
        console.error('Centers details error:', err);
        res.status(500).json({ error: 'Failed to fetch branch details' });
    }
});

// Admin only: create a branch
router.post('/', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { name, address, city, phone, email, manager_name, is_active } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Branch name is required' });
        }

        const { data, error } = await supabase
            .from('training_centers')
            .insert({
                name: name.trim(),
                address: address || null,
                city: city || 'Nashik',
                phone: phone || null,
                email: email || null,
                manager_name: manager_name || null,
                is_active: is_active !== undefined ? Boolean(is_active) : true
            })
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Create center error:', err);
        res.status(500).json({ error: 'Failed to create branch' });
    }
});

// Admin only: update a branch
router.put('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { name, address, city, phone, email, manager_name, is_active } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Branch name is required' });
        }

        const { data, error } = await supabase
            .from('training_centers')
            .update({
                name: name.trim(),
                address: address || null,
                city: city || 'Nashik',
                phone: phone || null,
                email: email || null,
                manager_name: manager_name || null,
                is_active: is_active !== undefined ? Boolean(is_active) : true,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        console.error('Update center error:', err);
        res.status(500).json({ error: 'Failed to update branch' });
    }
});

// Admin only: delete a branch
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { error } = await supabase
            .from('training_centers')
            .delete()
            .eq('id', req.params.id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: 'Branch deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete branch' });
    }
});

module.exports = router;
