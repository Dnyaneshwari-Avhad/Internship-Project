const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, staffOrAdmin } = require('../middleware/auth');

const VALID_CONDITIONS = ['New', 'Good', 'Needs Repair', 'Damaged'];

// Staff/Admin: list inventory assets
router.get('/', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { center_id, condition, search } = req.query;
        let query = supabase
            .from('inventory')
            .select(`
                *,
                training_centers(name)
            `)
            .order('created_at', { ascending: false });

        if (center_id) query = query.eq('center_id', center_id);
        if (condition) query = query.eq('condition', condition);
        if (search) {
            query = query.or(`item_name.ilike.%${search}%,category.ilike.%${search}%`);
        }

        const { data, error } = await query;
        if (error) return res.status(400).json({ error: error.message });
        res.json(data || []);
    } catch (err) {
        console.error('Get inventory error:', err);
        res.status(500).json({ error: 'Failed to fetch inventory' });
    }
});

// Staff/Admin: add inventory item
router.post('/', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { item_name, category, quantity, center_id, condition, notes } = req.body;
        if (!item_name || !item_name.trim()) {
            return res.status(400).json({ error: 'Item name is required' });
        }
        const qty = parseInt(quantity, 10);
        if (isNaN(qty) || qty < 0) {
            return res.status(400).json({ error: 'Quantity must be 0 or greater' });
        }
        const cond = condition || 'Good';
        if (!VALID_CONDITIONS.includes(cond)) {
            return res.status(400).json({ error: 'Invalid item condition' });
        }

        const { data, error } = await supabase
            .from('inventory')
            .insert({
                item_name: item_name.trim(),
                category: category ? category.trim() : null,
                quantity: qty,
                center_id: center_id || null,
                condition: cond,
                notes: notes || null
            })
            .select(`*, training_centers(name)`)
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Create inventory error:', err);
        res.status(500).json({ error: 'Failed to add inventory item' });
    }
});

// Staff/Admin: update inventory item / stock
router.put('/:id', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { item_name, category, quantity, center_id, condition, notes } = req.body;
        if (!item_name || !item_name.trim()) {
            return res.status(400).json({ error: 'Item name is required' });
        }
        const qty = parseInt(quantity, 10);
        if (isNaN(qty) || qty < 0) {
            return res.status(400).json({ error: 'Quantity must be 0 or greater' });
        }
        const cond = condition || 'Good';
        if (!VALID_CONDITIONS.includes(cond)) {
            return res.status(400).json({ error: 'Invalid item condition' });
        }

        const { data, error } = await supabase
            .from('inventory')
            .update({
                item_name: item_name.trim(),
                category: category ? category.trim() : null,
                quantity: qty,
                center_id: center_id || null,
                condition: cond,
                notes: notes || null,
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select(`*, training_centers(name)`)
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: 'Failed to update inventory item' });
    }
});

// Admin only: delete inventory item
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { error } = await supabase
            .from('inventory')
            .delete()
            .eq('id', req.params.id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: 'Inventory item deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete inventory item' });
    }
});

module.exports = router;
