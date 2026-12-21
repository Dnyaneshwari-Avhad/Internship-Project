const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, staffOrAdmin } = require('../middleware/auth');

const VALID_STATUSES = ['New', 'Contacted', 'Interested', 'Converted', 'Rejected'];

// Public: submit enquiry from website contact form (or admin can add walk-in enquiry)
router.post('/', async (req, res) => {
    try {
        const { full_name, name, email, phone, subject, message, college_name, course_id, center_id } = req.body;
        const resolvedName = (full_name || name || '').trim();
        const resolvedEmail = (email || '').trim().toLowerCase();

        if (!resolvedName || !resolvedEmail) {
            return res.status(400).json({ error: 'Full name and email are required' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail)) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }

        const { data, error } = await supabase
            .from('enquiries')
            .insert({
                full_name: resolvedName,
                email: resolvedEmail,
                phone: phone ? phone.trim() : null,
                subject: subject ? subject.trim() : null,
                message: message ? message.trim() : null,
                college_name: college_name ? college_name.trim() : null,
                course_id: course_id || null,
                center_id: center_id || null,
                status: 'New'
            })
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json({ message: 'Enquiry submitted successfully!', enquiry: data });
    } catch (err) {
        console.error('Create enquiry error:', err);
        res.status(500).json({ error: 'Failed to submit enquiry' });
    }
});

// Staff/Admin: list all enquiries with filters
router.get('/', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { status, center_id, course_id, search } = req.query;
        let query = supabase
            .from('enquiries')
            .select(`
                *,
                courses(name),
                training_centers(name)
            `)
            .order('created_at', { ascending: false });

        if (status) query = query.eq('status', status);
        if (center_id) query = query.eq('center_id', center_id);
        if (course_id) query = query.eq('course_id', course_id);
        if (search) {
            query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%`);
        }

        const { data, error } = await query;
        if (error) return res.status(400).json({ error: error.message });
        res.json(data || []);
    } catch (err) {
        console.error('Get enquiries error:', err);
        res.status(500).json({ error: 'Failed to fetch enquiries' });
    }
});

// Staff/Admin: update enquiry status/notes/branch
router.put('/:id', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { full_name, email, phone, subject, message, college_name, course_id, center_id, status, notes } = req.body;

        if (status && !VALID_STATUSES.includes(status)) {
            return res.status(400).json({ error: 'Invalid enquiry status' });
        }

        const updateData = {
            updated_at: new Date().toISOString()
        };
        if (full_name !== undefined) updateData.full_name = full_name.trim();
        if (email !== undefined) updateData.email = email.trim().toLowerCase();
        if (phone !== undefined) updateData.phone = phone;
        if (subject !== undefined) updateData.subject = subject;
        if (message !== undefined) updateData.message = message;
        if (college_name !== undefined) updateData.college_name = college_name;
        if (course_id !== undefined) updateData.course_id = course_id || null;
        if (center_id !== undefined) updateData.center_id = center_id || null;
        if (status !== undefined) updateData.status = status;
        if (notes !== undefined) updateData.notes = notes;

        const { data, error } = await supabase
            .from('enquiries')
            .update(updateData)
            .eq('id', req.params.id)
            .select(`
                *,
                courses(name),
                training_centers(name)
            `)
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        console.error('Update enquiry error:', err);
        res.status(500).json({ error: 'Failed to update enquiry' });
    }
});

// Staff/Admin: convert an enquiry into a Student record
router.post('/:id/convert', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { course_id, batch_id, center_id, college_name, joining_date } = req.body;

        const { data: enquiry, error: enqErr } = await supabase
            .from('enquiries')
            .select('*')
            .eq('id', req.params.id)
            .single();

        if (enqErr || !enquiry) {
            return res.status(404).json({ error: 'Enquiry not found' });
        }

        if (enquiry.status === 'Converted' && enquiry.converted_student_id) {
            return res.status(409).json({ error: 'This enquiry has already been converted to a student.' });
        }

        const cleanEmail = enquiry.email.trim().toLowerCase();

        // Check if student already exists with this email
        let { data: existingStudent } = await supabase
            .from('students')
            .select('*')
            .eq('email', cleanEmail)
            .maybeSingle();

        let studentRecord = existingStudent;
        if (!studentRecord) {
            const nameParts = enquiry.full_name.trim().split(/\s+/);
            const firstName = nameParts[0] || enquiry.full_name;
            const lastName = nameParts.slice(1).join(' ') || '';

            const { data: createdStudent, error: stuErr } = await supabase
                .from('students')
                .insert({
                    first_name: firstName,
                    last_name: lastName,
                    full_name: enquiry.full_name.trim(),
                    email: cleanEmail,
                    phone: enquiry.phone || null,
                    college_name: college_name || enquiry.college_name || null,
                    course_id: course_id || enquiry.course_id || null,
                    batch_id: batch_id || null,
                    center_id: center_id || enquiry.center_id || null,
                    status: 'active',
                    joining_date: joining_date || new Date().toISOString().split('T')[0]
                })
                .select()
                .single();

            if (stuErr) return res.status(400).json({ error: stuErr.message });
            studentRecord = createdStudent;

            await supabase.from('aptitude_progress').insert({
                student_id: studentRecord.id,
                total_lectures: 30,
                completed_lectures: 0
            });
        }

        // Update enquiry status to Converted
        const { data: updatedEnquiry, error: updErr } = await supabase
            .from('enquiries')
            .update({
                status: 'Converted',
                converted_student_id: studentRecord.id,
                course_id: course_id || enquiry.course_id || null,
                center_id: center_id || enquiry.center_id || null,
                updated_at: new Date().toISOString()
            })
            .eq('id', enquiry.id)
            .select()
            .single();

        if (updErr) return res.status(400).json({ error: updErr.message });

        res.json({
            message: 'Enquiry converted to student successfully!',
            enquiry: updatedEnquiry,
            student: studentRecord
        });
    } catch (err) {
        console.error('Convert enquiry error:', err);
        res.status(500).json({ error: 'Failed to convert enquiry' });
    }
});

// Admin only: delete enquiry
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { error } = await supabase
            .from('enquiries')
            .delete()
            .eq('id', req.params.id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: 'Enquiry deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete enquiry' });
    }
});

module.exports = router;
