/* ============================================
   Student Dashboard – JavaScript
   Profile, attendance, aptitude, fees, exams,
   placements, and announcements
   ============================================ */

var studentData = null;
var studentAttendance = [];
var studentAptitude = null;
var studentFeeSummary = null;
var studentExams = [];
var studentPlacements = [];
var studentApplications = [];

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute('student');
    if (!user) return;

    await loadStudentData();
    setupStudentNav();
    setupReceiptModal();
});

// ---- Load all student data ----
async function loadStudentData() {
    try {
        var students = await apiRequest('/students');
        if (students.length > 0) {
            studentData = students[0];
        }

        if (!studentData) {
            showToast('Student profile not found', 'error');
            return;
        }

        var results = await Promise.all([
            apiRequest('/attendance?student_id=' + studentData.id).catch(function () { return []; }),
            apiRequest('/aptitude/' + studentData.id).catch(function () { return null; }),
            apiRequest('/announcements').catch(function () { return []; }),
            apiRequest('/fees').catch(function () { return []; }),
            apiRequest('/exams/student/my-results').catch(function () { return []; }),
            apiRequest('/placements').catch(function () { return []; }),
            apiRequest('/placements/applications').catch(function () { return []; })
        ]);

        studentAttendance = results[0] || [];
        studentAptitude = results[1];
        var announcements = results[2] || [];
        var feeRows = results[3] || [];
        studentFeeSummary = feeRows.length > 0 ? feeRows[0] : null;
        studentExams = results[4] || [];
        studentPlacements = results[5] || [];
        studentApplications = results[6] || [];

        renderOverview();
        renderProfile();
        renderAttendance();
        renderAptitude();
        renderFees();
        renderExams();
        renderPlacements();
        renderAnnouncements(announcements);
    } catch (err) {
        console.error('Failed to load student data:', err);
        showToast('Failed to load your data', 'error');
    }
}

// ---- Render Overview ----
function renderOverview() {
    if (!studentData) return;

    setStatText('welcomeName', studentData.full_name);

    var badge = document.getElementById('overviewStatusBadge');
    if (badge) badge.textContent = (studentData.status || 'active').toUpperCase();

    var totalDays = studentAttendance.length;
    var presentDays = studentAttendance.filter(function (a) { return a.status === 'present'; }).length;
    var percentage = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;

    setStatText('attendancePercent', percentage + '%');
    setStatText('aptCompleted', studentAptitude ? studentAptitude.completed_lectures : 0);
    setStatText('overviewFeeBalance', studentFeeSummary ? formatCurrency(studentFeeSummary.remaining_balance) : '₹0');
    setStatText('overviewExamsCount', studentExams.length);

    setStatText('quickCourse', studentData.courses ? studentData.courses.name : '—');
    setStatText('quickBatch', studentData.batches ? studentData.batches.name : '—');
    setStatText('quickCenter', studentData.training_centers ? studentData.training_centers.name : '—');
    setStatText('quickJoiningDate', formatDate(studentData.joining_date));
}

// ---- Render Profile ----
function renderProfile() {
    if (!studentData) return;

    var initials = getInitials(studentData.full_name);
    setStatText('profileAvatar', initials);
    setStatText('profileHeaderName', studentData.full_name);
    setStatText('profileHeaderEmail', studentData.email);

    var details = document.getElementById('profileDetails');
    if (details) {
        details.innerHTML =
            profileRow('Full Name', escapeHtml(studentData.full_name)) +
            profileRow('Email', escapeHtml(studentData.email)) +
            profileRow('Phone', escapeHtml(studentData.phone || '—')) +
            profileRow('Date of Birth', studentData.date_of_birth ? formatDate(studentData.date_of_birth) : '—') +
            profileRow('College', escapeHtml(studentData.college_name || '—')) +
            profileRow('Branch / Department', escapeHtml(studentData.branch || '—')) +
            profileRow('Academic Year', escapeHtml(studentData.academic_year || '—')) +
            profileRow('Course', escapeHtml(studentData.courses ? studentData.courses.name : '—')) +
            profileRow('Batch', escapeHtml(studentData.batches ? studentData.batches.name : '—')) +
            profileRow('Training Center', escapeHtml(studentData.training_centers ? studentData.training_centers.name : '—')) +
            profileRow('Joining Date', formatDate(studentData.joining_date)) +
            profileRow('Status', '<span class="badge badge-success">' + escapeHtml(studentData.status || 'active') + '</span>');
    }
}

function profileRow(label, value) {
    return '<div class="profile-row"><span class="profile-row-label">' + label + '</span><span class="profile-row-value">' + value + '</span></div>';
}

// ---- Render Attendance ----
function renderAttendance() {
    var totalDays = studentAttendance.length;
    var presentDays = studentAttendance.filter(function (a) { return a.status === 'present'; }).length;
    var absentDays = totalDays - presentDays;
    var percentage = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;

    setStatText('attendanceSummaryBadge', percentage + '%');
    setStatText('attSummaryPercent', percentage + '%');
    setStatText('attSummaryPresent', presentDays);
    setStatText('attSummaryAbsent', absentDays);

    var tbody = document.getElementById('attendanceTableBody');
    if (tbody) {
        if (studentAttendance.length === 0) {
            tbody.innerHTML = '<tr><td colspan="2" class="table-empty">No attendance records yet</td></tr>';
            return;
        }

        tbody.innerHTML = studentAttendance.map(function (a) {
            var badge = a.status === 'present'
                ? '<span class="badge badge-success">Present</span>'
                : '<span class="badge badge-danger">Absent</span>';
            return '<tr><td>' + formatDate(a.date) + '</td><td>' + badge + '</td></tr>';
        }).join('');
    }
}

// ---- Render Aptitude ----
function renderAptitude() {
    var total = studentAptitude ? studentAptitude.total_lectures : 0;
    var completed = studentAptitude ? studentAptitude.completed_lectures : 0;
    var remaining = Math.max(0, total - completed);
    var percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

    setStatText('aptTotal', total);
    setStatText('aptCompletedDetail', completed);
    setStatText('aptRemainingDetail', remaining);
    setStatText('aptProgressPercent', percentage + '%');
    setStatText('aptProgressLabel', completed + ' / ' + total + ' Lectures');

    var bar = document.getElementById('aptProgressBar');
    if (bar) bar.style.width = percentage + '%';

    var notesEl = document.getElementById('aptitudeNotes');
    if (notesEl) {
        notesEl.textContent = (studentAptitude && studentAptitude.notes) ? studentAptitude.notes : 'No trainer notes yet.';
    }
}

// ---- Render Fees & Receipts ----
function renderFees() {
    var netFee = studentFeeSummary ? studentFeeSummary.net_fee : 0;
    var paid = studentFeeSummary ? studentFeeSummary.paid_amount : 0;
    var remaining = studentFeeSummary ? studentFeeSummary.remaining_balance : 0;
    var status = studentFeeSummary ? studentFeeSummary.fee_status : 'Not Assigned';

    setStatText('stuTotalFee', formatCurrency(netFee));
    setStatText('stuPaidFee', formatCurrency(paid));
    setStatText('stuRemainingFee', formatCurrency(remaining));
    setStatText('stuFeeStatus', status);

    var tbody = document.getElementById('studentPaymentsBody');
    if (!tbody) return;

    var payments = (studentFeeSummary && studentFeeSummary.payments) ? studentFeeSummary.payments : [];
    if (payments.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="table-empty">No payments recorded yet.</td></tr>';
        return;
    }

    tbody.innerHTML = payments.map(function (p) {
        return '<tr>' +
            '<td><strong>' + escapeHtml(p.receipt_number) + '</strong></td>' +
            '<td>' + formatDate(p.payment_date) + '</td>' +
            '<td><strong>' + formatCurrency(p.amount) + '</strong></td>' +
            '<td>' + escapeHtml(p.payment_mode) + '</td>' +
            '<td>' + escapeHtml(p.remarks || '—') + '</td>' +
            '<td><button type="button" class="btn btn-sm btn-secondary" onclick="viewReceipt(\'' + p.id + '\')"><i class="fa-solid fa-receipt"></i> Receipt</button></td>' +
            '</tr>';
    }).join('');
}

async function viewReceipt(paymentId) {
    try {
        var r = await apiRequest('/fees/receipt/' + paymentId);
        var modal = document.getElementById('receiptModal');
        var container = document.getElementById('receiptContent');
        if (!modal || !container) return;

        var centerName = (r.students && r.students.training_centers) ? r.students.training_centers.name : 'Streamline Tech';
        var courseName = (r.students && r.students.courses) ? r.students.courses.name : '—';

        container.innerHTML =
            '<div id="printableReceiptArea" style="border:1px solid var(--color-border);padding:20px;border-radius:8px;background:#fff;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:16px;">' +
            '<div><h3 style="margin:0;">Streamline Tech</h3><small>' + escapeHtml(centerName) + '</small></div>' +
            '<div style="text-align:right;"><strong>FEE RECEIPT</strong><br><small>#' + escapeHtml(r.receipt_number) + '</small></div>' +
            '</div>' +
            '<div class="profile-row"><span class="profile-row-label">Student Name</span><span class="profile-row-value">' + escapeHtml(r.students ? r.students.full_name : '') + '</span></div>' +
            '<div class="profile-row"><span class="profile-row-label">Email</span><span class="profile-row-value">' + escapeHtml(r.students ? r.students.email : '') + '</span></div>' +
            '<div class="profile-row"><span class="profile-row-label">Course</span><span class="profile-row-value">' + escapeHtml(courseName) + '</span></div>' +
            '<div class="profile-row"><span class="profile-row-label">Payment Date</span><span class="profile-row-value">' + formatDate(r.payment_date) + '</span></div>' +
            '<div class="profile-row"><span class="profile-row-label">Payment Mode</span><span class="profile-row-value">' + escapeHtml(r.payment_mode) + '</span></div>' +
            '<div class="profile-row"><span class="profile-row-label">Amount Paid</span><span class="profile-row-value" style="font-size:1.1rem;color:var(--color-success);"><strong>' + formatCurrency(r.amount) + '</strong></span></div>' +
            (r.remarks ? '<div class="profile-row"><span class="profile-row-label">Remarks</span><span class="profile-row-value">' + escapeHtml(r.remarks) + '</span></div>' : '') +
            '<p style="margin-top:16px;font-size:0.8rem;color:var(--color-text-muted);text-align:center;">This is a system-generated receipt from Streamline Tech ERP.</p>' +
            '</div>';

        modal.classList.add('active');
    } catch (err) {
        showToast(err.message || 'Failed to load receipt', 'error');
    }
}

function setupReceiptModal() {
    var modal = document.getElementById('receiptModal');
    ['closeReceiptModal', 'closeReceiptBtn'].forEach(function (id) {
        var btn = document.getElementById(id);
        if (btn && modal) btn.addEventListener('click', function () { modal.classList.remove('active'); });
    });
    if (modal) {
        modal.addEventListener('click', function (e) {
            if (e.target === modal) modal.classList.remove('active');
        });
    }
    var printBtn = document.getElementById('printReceiptBtn');
    if (printBtn) {
        printBtn.addEventListener('click', function () {
            var area = document.getElementById('printableReceiptArea');
            if (!area) return;
            var win = window.open('', '_blank', 'width=720,height=600');
            win.document.write('<html><head><title>Fee Receipt</title><style>body{font-family:Inter,Arial,sans-serif;padding:24px;} .profile-row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #eee;}</style></head><body>' + area.innerHTML + '</body></html>');
            win.document.close();
            win.focus();
            win.print();
        });
    }
}

// ---- Render Exams & Results ----
function renderExams() {
    var tbody = document.getElementById('studentExamsBody');
    if (!tbody) return;

    if (studentExams.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No exam results published yet.</td></tr>';
        return;
    }

    tbody.innerHTML = studentExams.map(function (r) {
        var ex = r.exams || {};
        var badge = r.result_status === 'Pass'
            ? '<span class="badge badge-success">Pass</span>'
            : '<span class="badge badge-danger">Fail</span>';

        return '<tr>' +
            '<td><strong>' + escapeHtml(ex.title || 'Exam') + '</strong></td>' +
            '<td>' + formatDate(ex.exam_date) + '</td>' +
            '<td>' + escapeHtml(ex.courses ? ex.courses.name : '—') + '</td>' +
            '<td>' + r.marks_obtained + ' / ' + r.max_marks + '</td>' +
            '<td>' + r.percentage + '%</td>' +
            '<td>' + badge + '</td>' +
            '<td>' + escapeHtml(r.remarks || '—') + '</td>' +
            '</tr>';
    }).join('');
}

// ---- Render Placements ----
function renderPlacements() {
    var listEl = document.getElementById('studentPlacementsList');
    if (listEl) {
        if (studentPlacements.length === 0) {
            listEl.innerHTML = '<div class="table-empty">No active placement opportunities available right now.</div>';
        } else {
            listEl.innerHTML = studentPlacements.map(function (p) {
                var app = p.my_application;
                var actionHtml = app
                    ? '<span class="badge badge-primary">Status: ' + escapeHtml(app.status) + '</span>'
                    : '<button type="button" class="btn btn-primary btn-sm" onclick="applyForPlacement(\'' + p.id + '\')"><i class="fa-solid fa-paper-plane"></i> Apply Now</button>';

                return '<div class="card">' +
                    '<div class="card-header"><div><h4 style="margin-bottom:2px;">' + escapeHtml(p.job_role) + '</h4>' +
                    '<small class="text-primary"><strong>' + escapeHtml(p.company_name) + '</strong></small></div>' +
                    (p.package_lpa ? '<span class="badge badge-success">' + escapeHtml(p.package_lpa) + '</span>' : '') +
                    '</div>' +
                    '<p style="font-size:0.88rem;">' + escapeHtml(p.description || 'Exciting career opportunity for eligible trainees.') + '</p>' +
                    '<div style="font-size:0.82rem;color:var(--color-text-secondary);margin-bottom:12px;">' +
                    (p.location ? '<div><i class="fa-solid fa-location-dot"></i> ' + escapeHtml(p.location) + '</div>' : '') +
                    (p.eligibility_criteria ? '<div><i class="fa-solid fa-check-double"></i> Eligibility: ' + escapeHtml(p.eligibility_criteria) + '</div>' : '') +
                    (p.min_attendance > 0 ? '<div><i class="fa-solid fa-clipboard-check"></i> Min Attendance: ' + p.min_attendance + '%</div>' : '') +
                    (p.last_date ? '<div><i class="fa-regular fa-calendar"></i> Apply By: ' + formatDate(p.last_date) + '</div>' : '') +
                    '</div>' +
                    '<div>' + actionHtml + '</div>' +
                    '</div>';
            }).join('');
        }
    }

    var appsBody = document.getElementById('studentAppsBody');
    if (appsBody) {
        if (studentApplications.length === 0) {
            appsBody.innerHTML = '<tr><td colspan="6" class="table-empty">You haven\'t applied to any opportunities yet.</td></tr>';
        } else {
            appsBody.innerHTML = studentApplications.map(function (a) {
                var pl = a.placements || {};
                var statusClass = a.status === 'Selected' ? 'badge-success' : (a.status === 'Shortlisted' ? 'badge-primary' : (a.status === 'Rejected' ? 'badge-danger' : 'badge-warning'));
                return '<tr>' +
                    '<td><strong>' + escapeHtml(pl.company_name || '—') + '</strong></td>' +
                    '<td>' + escapeHtml(pl.job_role || '—') + '</td>' +
                    '<td>' + escapeHtml(pl.package_lpa || '—') + '</td>' +
                    '<td>' + formatDate(a.applied_at) + '</td>' +
                    '<td><span class="badge ' + statusClass + '">' + escapeHtml(a.status) + '</span></td>' +
                    '<td>' + escapeHtml(a.remarks || '—') + '</td>' +
                    '</tr>';
            }).join('');
        }
    }
}

async function applyForPlacement(placementId) {
    try {
        await apiRequest('/placements/' + placementId + '/apply', { method: 'POST' });
        showToast('Application submitted successfully!', 'success');
        var results = await Promise.all([
            apiRequest('/placements'),
            apiRequest('/placements/applications')
        ]);
        studentPlacements = results[0] || [];
        studentApplications = results[1] || [];
        renderPlacements();
    } catch (err) {
        showToast(err.message || 'Failed to apply', 'error');
    }
}

// ---- Render Announcements ----
function renderAnnouncements(announcements) {
    var container = document.getElementById('announcementsList');
    if (!container) return;

    if (announcements.length === 0) {
        container.innerHTML = '<div class="table-empty"><i class="fa-solid fa-bullhorn"></i><br>No announcements</div>';
        return;
    }

    container.innerHTML = announcements.map(function (a) {
        return '<div class="announcement-card">' +
            '<h4>' + escapeHtml(a.title) + '</h4>' +
            '<p>' + escapeHtml(a.content) + '</p>' +
            '<span class="announcement-date"><i class="fa-solid fa-clock"></i> ' + formatDate(a.created_at) + '</span>' +
            '</div>';
    }).join('');
}

// ---- Section Navigation ----
function setupStudentNav() {
    var links = document.querySelectorAll('.sidebar-link[data-section]');
    links.forEach(function (link) {
        link.addEventListener('click', function (e) {
            e.preventDefault();

            links.forEach(function (l) { l.classList.remove('active'); });
            this.classList.add('active');

            var sectionId = this.dataset.section + 'Section';
            document.querySelectorAll('[id$="Section"]').forEach(function (sec) {
                sec.classList.add('hidden');
            });
            var target = document.getElementById(sectionId);
            if (target) target.classList.remove('hidden');

            var pageTitle = document.querySelector('.page-title');
            if (pageTitle) pageTitle.textContent = this.textContent.trim();

            var sidebar = document.querySelector('.sidebar');
            var overlay = document.querySelector('.sidebar-overlay');
            if (sidebar) sidebar.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
        });
    });
}

function setStatText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

window.viewReceipt = viewReceipt;
window.applyForPlacement = applyForPlacement;
