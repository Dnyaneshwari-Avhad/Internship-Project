const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { authMiddleware, adminOnly, staffOrAdmin } = require('../middleware/auth');

function formatExamResult(result, exam) {
    const maxMarks = Number(exam.max_marks || 100);
    const passingMarks = Number(exam.passing_marks || 40);
    const obtained = Number(result.marks_obtained || 0);
    const percentage = maxMarks > 0 ? Math.round((obtained / maxMarks) * 10000) / 100 : 0;
    const status = obtained >= passingMarks ? 'Pass' : 'Fail';

    return {
        ...result,
        marks_obtained: obtained,
        max_marks: maxMarks,
        passing_marks: passingMarks,
        percentage,
        result_status: status
    };
}

// Get exams (filtered by center/course/batch)
router.get('/', authMiddleware, async (req, res) => {
    try {
        const { center_id, course_id, batch_id } = req.query;
        let query = supabase
            .from('exams')
            .select(`
                *,
                courses(name),
                batches(name),
                training_centers(name)
            `)
            .order('exam_date', { ascending: false });

        if (center_id) query = query.eq('center_id', center_id);
        if (course_id) query = query.eq('course_id', course_id);
        if (batch_id) query = query.eq('batch_id', batch_id);

        const { data, error } = await query;
        if (error) return res.status(400).json({ error: error.message });
        res.json(data || []);
    } catch (err) {
        console.error('Get exams error:', err);
        res.status(500).json({ error: 'Failed to fetch exams' });
    }
});

// Student: view own exam results
router.get('/student/my-results', authMiddleware, async (req, res) => {
    try {
        const { data: student } = await supabase
            .from('students')
            .select('id')
            .eq('user_id', req.user.id)
            .maybeSingle();

        if (!student) return res.json([]);

        const { data, error } = await supabase
            .from('exam_results')
            .select(`
                *,
                exams(id, title, exam_date, max_marks, passing_marks, courses(name), batches(name), training_centers(name))
            `)
            .eq('student_id', student.id)
            .order('created_at', { ascending: false });

        if (error) return res.status(400).json({ error: error.message });

        const formatted = (data || []).map(r => formatExamResult(r, r.exams || {}));
        res.json(formatted);
    } catch (err) {
        console.error('My results error:', err);
        res.status(500).json({ error: 'Failed to fetch exam results' });
    }
});

// Staff/Admin: create exam
router.post('/', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { title, course_id, batch_id, center_id, exam_date, max_marks, passing_marks } = req.body;
        if (!title || !title.trim()) {
            return res.status(400).json({ error: 'Exam title is required' });
        }
        const maxM = Number(max_marks || 100);
        const passM = Number(passing_marks !== undefined ? passing_marks : 40);
        if (maxM <= 0 || passM < 0 || passM > maxM) {
            return res.status(400).json({ error: 'Invalid max marks or passing marks' });
        }

        const { data, error } = await supabase
            .from('exams')
            .insert({
                title: title.trim(),
                course_id: course_id || null,
                batch_id: batch_id || null,
                center_id: center_id || null,
                exam_date: exam_date || new Date().toISOString().split('T')[0],
                max_marks: maxM,
                passing_marks: passM
            })
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(data);
    } catch (err) {
        console.error('Create exam error:', err);
        res.status(500).json({ error: 'Failed to create exam' });
    }
});

// Staff/Admin: update exam
router.put('/:id', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { title, course_id, batch_id, center_id, exam_date, max_marks, passing_marks } = req.body;
        if (!title || !title.trim()) {
            return res.status(400).json({ error: 'Exam title is required' });
        }

        const { data, error } = await supabase
            .from('exams')
            .update({
                title: title.trim(),
                course_id: course_id || null,
                batch_id: batch_id || null,
                center_id: center_id || null,
                exam_date: exam_date || new Date().toISOString().split('T')[0],
                max_marks: Number(max_marks || 100),
                passing_marks: Number(passing_marks !== undefined ? passing_marks : 40),
                updated_at: new Date().toISOString()
            })
            .eq('id', req.params.id)
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: 'Failed to update exam' });
    }
});

// Admin only: delete exam
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
    try {
        const { error } = await supabase
            .from('exams')
            .delete()
            .eq('id', req.params.id);

        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: 'Exam deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete exam' });
    }
});

// Staff/Admin: get students & marks for an exam
router.get('/:examId/results', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { data: exam, error: examErr } = await supabase
            .from('exams')
            .select('*, courses(name), batches(name), training_centers(name)')
            .eq('id', req.params.examId)
            .single();

        if (examErr || !exam) return res.status(404).json({ error: 'Exam not found' });

        // Fetch eligible students (filtered by batch/course/center if specified on exam)
        let stuQuery = supabase
            .from('students')
            .select('id, full_name, email, center_id, course_id, batch_id, training_centers(name)')
            .eq('status', 'active')
            .order('full_name');

        if (exam.batch_id) stuQuery = stuQuery.eq('batch_id', exam.batch_id);
        else if (exam.course_id) stuQuery = stuQuery.eq('course_id', exam.course_id);
        if (exam.center_id) stuQuery = stuQuery.eq('center_id', exam.center_id);

        const [{ data: students }, { data: existingResults }] = await Promise.all([
            stuQuery,
            supabase.from('exam_results').select('*').eq('exam_id', exam.id)
        ]);

        const resultMap = {};
        (existingResults || []).forEach(r => {
            resultMap[r.student_id] = r;
        });

        const rows = (students || []).map(s => {
            const existing = resultMap[s.id];
            if (existing) {
                return {
                    student: s,
                    ...formatExamResult(existing, exam),
                    graded: true
                };
            }
            return {
                student: s,
                student_id: s.id,
                exam_id: exam.id,
                marks_obtained: '',
                max_marks: Number(exam.max_marks),
                passing_marks: Number(exam.passing_marks),
                percentage: null,
                result_status: 'Pending',
                remarks: '',
                graded: false
            };
        });

        res.json({ exam, results: rows });
    } catch (err) {
        console.error('Exam results error:', err);
        res.status(500).json({ error: 'Failed to load exam results' });
    }
});

// Staff/Admin: save or update marks for an exam
router.post('/:examId/results', authMiddleware, staffOrAdmin, async (req, res) => {
    try {
        const { results } = req.body; // [{ student_id, marks_obtained, remarks }]
        if (!results || !Array.isArray(results) || results.length === 0) {
            return res.status(400).json({ error: 'Results array is required' });
        }

        const { data: exam, error: examErr } = await supabase
            .from('exams')
            .select('id, max_marks')
            .eq('id', req.params.examId)
            .single();

        if (examErr || !exam) return res.status(404).json({ error: 'Exam not found' });

        for (const r of results) {
            const marks = Number(r.marks_obtained);
            if (isNaN(marks) || marks < 0 || marks > Number(exam.max_marks)) {
                return res.status(400).json({
                    error: `Marks must be between 0 and ${exam.max_marks}`
                });
            }
        }

        const payload = results.map(r => ({
            exam_id: exam.id,
            student_id: r.student_id,
            marks_obtained: Number(r.marks_obtained),
            remarks: r.remarks || null,
            updated_at: new Date().toISOString()
        }));

        const { data, error } = await supabase
            .from('exam_results')
            .upsert(payload, { onConflict: 'exam_id,student_id' })
            .select();

        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
    } catch (err) {
        console.error('Save exam results error:', err);
        res.status(500).json({ error: 'Failed to save exam results' });
    }
});

module.exports = router;
