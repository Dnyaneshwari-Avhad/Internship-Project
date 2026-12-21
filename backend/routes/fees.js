const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, staffOrAdmin } = require('../middleware/auth');

function computeFeeSummary(feeRow, payments) {
    const totalFee = Number(feeRow.total_fee || 0);
    const discount = Number(feeRow.discount || 0);
    const netFee = Math.max(0, totalFee - discount);
    const paidAmount = (payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const remaining = Math.max(0, netFee - paidAmount);

    let feeStatus = 'Pending';
    if (netFee > 0 && remaining <= 0) {
        feeStatus = 'Paid';
    } else if (paidAmount > 0 && remaining > 0) {
        feeStatus = 'Partial';
    } else if (netFee === 0 && paidAmount > 0) {
        feeStatus = 'Paid';
    }

    return {
        ...feeRow,
        total_fee: totalFee,
        discount,
        net_fee: netFee,
        paid_amount: paidAmount,
        remaining_balance: remaining,
        fee_status: feeStatus,
        payments: payments || []
    };
}

function generateReceiptNumber() {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = Math.floor(1000 + Math.random() * 9000);
    return `ST-${datePart}-${randPart}`;
}

// Get fees (students see only their own; staff/admin see all with filters)
router.get('/', authMiddleware, async (req, res) => {
    try {
        const { center_id, status, search } = req.query;

        let feeQuery = supabase
            .from('student_fees')
            .select(`
                *,
                students(id, full_name, email, phone, user_id, center_id, course_id, courses(name, fee), training_centers(name)),
                courses(name),
                training_centers(name)
            `)
            .order('updated_at', { ascending: false });

        if (req.user.profile.role === 'student') {
            const { data: ownStudent } = await supabase
                .from('students')
                .select('id')
                .eq('user_id', req.user.id)
                .maybeSingle();

            if (!ownStudent) return res.json([]);
            feeQuery = feeQuery.eq('student_id', ownStudent.id);
        } else if (center_id) {
            feeQuery = feeQuery.eq('center_id', center_id);
        }

        const { data: feeRows, error: feeErr } = await feeQuery;
        if (feeErr) return res.status(400).json({ error: feeErr.message });

        const feeIds = (feeRows || []).map(f => f.id);
        let paymentsByFeeId = {};

        if (feeIds.length > 0) {
            const { data: payments, error: payErr } = await supabase
                .from('fee_payments')
                .select('*')
                .in('student_fee_id', feeIds)
                .order('payment_date', { ascending: false });

            if (!payErr && payments) {
                payments.forEach(p => {
                    if (!paymentsByFeeId[p.student_fee_id]) paymentsByFeeId[p.student_fee_id] = [];
                    paymentsByFeeId[p.student_fee_id].push(p);
                });
            }
        }

        let summaries = (feeRows || []).map(f => computeFeeSummary(f, paymentsByFeeId[f.id] || []));

        if (status) {
            summaries = summaries.filter(s => s.fee_status.toLowerCase() === status.toLowerCase());
        }
        if (search) {
            const q = search.trim().toLowerCase();
            summaries = summaries.filter(s =>
                (s.students && s.students.full_name && s.students.full_name.toLowerCase().includes(q)) ||
                (s.students && s.students.email && s.students.email.toLowerCase().includes(q))
            );
        }

        res.json(summaries);
    } catch (err) {
        console.error('Get fees error:', err);
        res.status(500).json({ error: 'Failed to fetch fee records' });
    }
});

// Staff/Admin: assign or update a student's fee structure
router.post('/assign', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { student_id, course_id, center_id, total_fee, discount, notes } = req.body;
        if (!student_id || total_fee === undefined || Number(total_fee) < 0) {
            return res.status(400).json({ error: 'Student and valid total fee are required' });
        }

        const { data: student, error: stuErr } = await supabase
            .from('students')
            .select('id, course_id, center_id')
            .eq('id', student_id)
            .single();

        if (stuErr || !student) {
            return res.status(404).json({ error: 'Student not found' });
        }

        const { data, error } = await supabase
            .from('student_fees')
            .upsert({
                student_id,
                course_id: course_id || student.course_id || null,
                center_id: center_id || student.center_id || null,
                total_fee: Number(total_fee),
                discount: Number(discount || 0),
                notes: notes || null,
                updated_at: new Date().toISOString()
            }, { onConflict: 'student_id' })
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Assign fee error:', err);
        res.status(500).json({ error: 'Failed to save student fee' });
    }
});

// Staff/Admin: record a full or partial payment
router.post('/payment', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { student_id, amount, payment_date, payment_mode, remarks, total_fee } = req.body;
        const payAmount = Number(amount);

        if (!student_id || !payAmount || payAmount <= 0) {
            return res.status(400).json({ error: 'Student and valid positive payment amount are required' });
        }

        // Find or initialize student_fees row
        let { data: feeRow } = await supabase
            .from('student_fees')
            .select('*')
            .eq('student_id', student_id)
            .maybeSingle();

        if (!feeRow) {
            const { data: student } = await supabase
                .from('students')
                .select('id, course_id, center_id, courses(fee)')
                .eq('id', student_id)
                .single();

            if (!student) return res.status(404).json({ error: 'Student not found' });

            const defaultFee = Number(total_fee || (student.courses && student.courses.fee) || payAmount);
            const { data: createdFee, error: createFeeErr } = await supabase
                .from('student_fees')
                .insert({
                    student_id,
                    course_id: student.course_id || null,
                    center_id: student.center_id || null,
                    total_fee: defaultFee,
                    discount: 0
                })
                .select()
                .single();

            if (createFeeErr) return res.status(400).json({ error: createFeeErr.message });
            feeRow = createdFee;
        }

        const { data: existingPayments } = await supabase
            .from('fee_payments')
            .select('amount')
            .eq('student_fee_id', feeRow.id);

        const currentSummary = computeFeeSummary(feeRow, existingPayments || []);
        if (currentSummary.net_fee > 0 && payAmount > currentSummary.remaining_balance) {
            return res.status(400).json({
                error: `Payment exceeds remaining balance of ₹${currentSummary.remaining_balance}`
            });
        }

        const { data: payment, error: payErr } = await supabase
            .from('fee_payments')
            .insert({
                student_fee_id: feeRow.id,
                student_id,
                amount: payAmount,
                payment_date: payment_date || new Date().toISOString().split('T')[0],
                payment_mode: payment_mode || 'Cash',
                receipt_number: generateReceiptNumber(),
                remarks: remarks || null,
                recorded_by: req.user.id
            })
            .select()
            .single();

        if (payErr) return res.status(400).json({ error: payErr.message });
        res.status(201).json(payment);
    } catch (err) {
        console.error('Record payment error:', err);
        res.status(500).json({ error: 'Failed to record payment' });
    }
});

// Get printable receipt details
router.get('/receipt/:paymentId', authMiddleware, async (req, res) => {
    try {
        const { data: payment, error } = await supabase
            .from('fee_payments')
            .select(`
                *,
                students(id, full_name, email, phone, user_id, college_name, courses(name), training_centers(name, address, phone)),
                student_fees(total_fee, discount)
            `)
            .eq('id', req.params.paymentId)
            .single();

        if (error || !payment) {
            return res.status(404).json({ error: 'Payment receipt not found' });
        }

        if (
            req.user.profile.role === 'student' &&
            (!payment.students || payment.students.user_id !== req.user.id)
        ) {
            return res.status(403).json({ error: 'Access denied' });
        }

        res.json(payment);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch receipt' });
    }
});

// Admin only: delete payment record
router.delete('/payment/:paymentId', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { error } = await supabase
            .from('fee_payments')
            .delete()
            .eq('id', req.params.paymentId);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: 'Payment deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete payment' });
    }
});

module.exports = router;
