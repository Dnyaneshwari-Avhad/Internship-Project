/* ============================================
   Admin Exam & Result Management – JavaScript
   ============================================ */

var examsList = [];
var examUserRole = 'admin';
var activeExamMax = 100;
var activeExamPass = 40;

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute(['admin', 'staff']);
    if (!user) return;
    examUserRole = user.profile.role;

    await loadExamDropdowns();
    await loadExams();
    setupExamEvents();
});

async function loadExamDropdowns() {
    try {
        var res = await Promise.all([
            apiRequest('/centers'),
            apiRequest('/courses'),
            apiRequest('/batches')
        ]);
        fillExamSel('examFilterBranch', res[0] || [], 'All Branches');
        fillExamSel('examCenter', res[0] || [], 'All Branches');
        fillExamSel('examCourse', res[1] || [], 'All Courses');
        fillExamSel('examBatch', res[2] || [], 'All Batches');
    } catch (err) {
        console.error('Dropdown error:', err);
    }
}

function fillExamSel(id, items, placeholder) {
    var el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">' + placeholder + '</option>';
    items.forEach(function (i) {
        var opt = document.createElement('option');
        opt.value = i.id;
        opt.textContent = i.name;
        el.appendChild(opt);
    });
}

async function loadExams() {
    try {
        var branch = document.getElementById('examFilterBranch').value;
        var query = branch ? '?center_id=' + branch : '';
        examsList = await apiRequest('/exams' + query);
        renderExamsTable();
    } catch (err) {
        showToast(err.message || 'Failed to load exams', 'error');
    }
}

function renderExamsTable() {
    var tbody = document.getElementById('examsTableBody');
    if (examsList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No exams created yet.</td></tr>';
        return;
    }

    tbody.innerHTML = examsList.map(function (ex) {
        var deleteBtn = examUserRole === 'admin'
            ? '<button class="btn btn-sm btn-danger" onclick="deleteExam(\'' + ex.id + '\')"><i class="fa-solid fa-trash"></i></button>'
            : '';
        return '<tr>' +
            '<td><strong>' + escapeHtml(ex.title) + '</strong></td>' +
            '<td>' + escapeHtml(ex.training_centers ? ex.training_centers.name : 'All') + '</td>' +
            '<td>' + escapeHtml(ex.courses ? ex.courses.name : 'All') + '</td>' +
            '<td>' + escapeHtml(ex.batches ? ex.batches.name : 'All') + '</td>' +
            '<td>' + formatDate(ex.exam_date) + '</td>' +
            '<td>' + ex.max_marks + ' / ' + ex.passing_marks + '</td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-primary" onclick="openMarksModal(\'' + ex.id + '\')"><i class="fa-solid fa-list-check"></i> Marks</button>' +
            '<button class="btn btn-sm btn-secondary" onclick="editExam(\'' + ex.id + '\')"><i class="fa-solid fa-pen"></i></button>' +
            deleteBtn +
            '</div></td></tr>';
    }).join('');
}

function setupExamEvents() {
    document.getElementById('addExamBtn').addEventListener('click', function () {
        document.getElementById('examForm').reset();
        document.getElementById('examId').value = '';
        document.getElementById('examDate').value = new Date().toISOString().split('T')[0];
        document.getElementById('examMaxMarks').value = 100;
        document.getElementById('examPassMarks').value = 40;
        document.getElementById('examModalTitle').textContent = 'Create Exam';
        document.getElementById('examModal').classList.add('active');
    });

    document.getElementById('examFilterBranch').addEventListener('change', loadExams);

    document.getElementById('examForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var id = document.getElementById('examId').value;
        var payload = {
            title: document.getElementById('examTitle').value.trim(),
            center_id: document.getElementById('examCenter').value || null,
            course_id: document.getElementById('examCourse').value || null,
            batch_id: document.getElementById('examBatch').value || null,
            exam_date: document.getElementById('examDate').value,
            max_marks: Number(document.getElementById('examMaxMarks').value),
            passing_marks: Number(document.getElementById('examPassMarks').value)
        };

        try {
            if (id) {
                await apiRequest('/exams/' + id, { method: 'PUT', body: payload });
                showToast('Exam updated successfully', 'success');
            } else {
                await apiRequest('/exams', { method: 'POST', body: payload });
                showToast('Exam created successfully', 'success');
            }
            closeExamModals();
            await loadExams();
        } catch (err) {
            showToast(err.message || 'Failed to save exam', 'error');
        }
    });

    document.getElementById('marksForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var examId = document.getElementById('marksExamId').value;
        var rows = document.querySelectorAll('#marksTableBody tr[data-student-id]');
        var results = [];

        rows.forEach(function (row) {
            var val = row.querySelector('.marks-input').value;
            if (val !== '') {
                results.push({
                    student_id: row.dataset.studentId,
                    marks_obtained: Number(val),
                    remarks: row.querySelector('.remarks-input').value.trim()
                });
            }
        });

        if (results.length === 0) {
            showToast('Enter marks for at least one student', 'warning');
            return;
        }

        try {
            await apiRequest('/exams/' + examId + '/results', { method: 'POST', body: { results: results } });
            showToast('Exam results saved!', 'success');
            closeExamModals();
        } catch (err) {
            showToast(err.message || 'Failed to save results', 'error');
        }
    });

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closeExamModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closeExamModals(); });
    });
}

function closeExamModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function editExam(id) {
    var ex = examsList.find(function (item) { return item.id === id; });
    if (!ex) return;
    document.getElementById('examId').value = ex.id;
    document.getElementById('examTitle').value = ex.title || '';
    document.getElementById('examCenter').value = ex.center_id || '';
    document.getElementById('examCourse').value = ex.course_id || '';
    document.getElementById('examBatch').value = ex.batch_id || '';
    document.getElementById('examDate').value = ex.exam_date || '';
    document.getElementById('examMaxMarks').value = ex.max_marks;
    document.getElementById('examPassMarks').value = ex.passing_marks;
    document.getElementById('examModalTitle').textContent = 'Edit Exam';
    document.getElementById('examModal').classList.add('active');
}

async function openMarksModal(examId) {
    try {
        var data = await apiRequest('/exams/' + examId + '/results');
        var ex = data.exam;
        activeExamMax = Number(ex.max_marks || 100);
        activeExamPass = Number(ex.passing_marks || 40);

        document.getElementById('marksExamId').value = ex.id;
        document.getElementById('marksModalTitle').textContent = 'Marks: ' + ex.title;
        document.getElementById('marksExamMeta').textContent =
            'Max Marks: ' + activeExamMax + ' | Passing Marks: ' + activeExamPass + ' | Date: ' + formatDate(ex.exam_date);

        var tbody = document.getElementById('marksTableBody');
        if (!data.results || data.results.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="table-empty">No eligible active students found for this exam.</td></tr>';
        } else {
            tbody.innerHTML = data.results.map(function (r) {
                var st = r.student || {};
                var pctText = r.graded ? (r.percentage + '% (' + r.result_status + ')') : '—';
                return '<tr data-student-id="' + st.id + '">' +
                    '<td><strong>' + escapeHtml(st.full_name || '—') + '</strong><br><small class="text-muted">' + escapeHtml(st.training_centers ? st.training_centers.name : '') + '</small></td>' +
                    '<td><input type="number" class="form-input marks-input" min="0" max="' + activeExamMax + '" step="0.5" value="' + (r.graded ? r.marks_obtained : '') + '" oninput="previewRowResult(this)"></td>' +
                    '<td class="row-result-preview">' + pctText + '</td>' +
                    '<td><input type="text" class="form-input remarks-input" value="' + escapeHtml(r.remarks || '') + '" placeholder="Optional"></td>' +
                    '</tr>';
            }).join('');
        }

        document.getElementById('marksModal').classList.add('active');
    } catch (err) {
        showToast(err.message || 'Failed to load students', 'error');
    }
}

function previewRowResult(input) {
    var td = input.closest('tr').querySelector('.row-result-preview');
    var val = input.value;
    if (val === '') { td.textContent = '—'; return; }
    var marks = Number(val);
    var pct = Math.round((marks / activeExamMax) * 10000) / 100;
    var status = marks >= activeExamPass ? 'Pass' : 'Fail';
    td.innerHTML = pct + '% <span class="badge ' + (status === 'Pass' ? 'badge-success' : 'badge-danger') + '">' + status + '</span>';
}

async function deleteExam(id) {
    if (!confirm('Delete this exam and all its marks?')) return;
    try {
        await apiRequest('/exams/' + id, { method: 'DELETE' });
        showToast('Exam deleted', 'success');
        await loadExams();
    } catch (err) {
        showToast(err.message || 'Failed to delete exam', 'error');
    }
}

window.editExam = editExam;
window.openMarksModal = openMarksModal;
window.previewRowResult = previewRowResult;
window.deleteExam = deleteExam;
