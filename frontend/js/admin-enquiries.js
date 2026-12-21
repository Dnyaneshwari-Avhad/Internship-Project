/* ============================================
   Admin Admission & Enquiry Management – JavaScript
   ============================================ */

var enquiriesList = [];
var enqCenters = [];
var enqCourses = [];
var enqBatches = [];
var enqRole = 'admin';

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute(['admin', 'staff']);
    if (!user) return;
    enqRole = user.profile.role;

    await loadEnquiryDropdowns();
    await loadEnquiries();
    setupEnquiryEvents();
});

async function loadEnquiryDropdowns() {
    try {
        var res = await Promise.all([
            apiRequest('/centers'),
            apiRequest('/courses'),
            apiRequest('/batches')
        ]);
        enqCenters = res[0] || [];
        enqCourses = res[1] || [];
        enqBatches = res[2] || [];

        fillSelect('enqFilterBranch', enqCenters, 'All Branches');
        fillSelect('enqCenter', enqCenters, 'Select Branch');
        fillSelect('convertCenter', enqCenters, 'Select Branch');
        fillSelect('enqCourse', enqCourses, 'Select Course');
        fillSelect('convertCourse', enqCourses, 'Select Course');
        fillSelect('convertBatch', enqBatches, 'Select Batch (Optional)');
    } catch (err) {
        console.error('Dropdown error:', err);
    }
}

function fillSelect(id, list, placeholder) {
    var el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '<option value="">' + placeholder + '</option>';
    list.forEach(function (item) {
        var opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.name;
        el.appendChild(opt);
    });
}

async function loadEnquiries() {
    try {
        var params = [];
        var branch = document.getElementById('enqFilterBranch').value;
        var status = document.getElementById('enqFilterStatus').value;
        var search = document.getElementById('enqSearch').value.trim();

        if (branch) params.push('center_id=' + branch);
        if (status) params.push('status=' + encodeURIComponent(status));
        if (search) params.push('search=' + encodeURIComponent(search));

        var query = params.length ? '?' + params.join('&') : '';
        enquiriesList = await apiRequest('/enquiries' + query);
        updateEnquiryStats();
        renderEnquiriesTable();
    } catch (err) {
        showToast(err.message || 'Failed to load enquiries', 'error');
    }
}

function updateEnquiryStats() {
    document.getElementById('enqTotalCount').textContent = enquiriesList.length;
    document.getElementById('enqNewCount').textContent = enquiriesList.filter(function (e) { return e.status === 'New'; }).length;
    document.getElementById('enqInterestedCount').textContent = enquiriesList.filter(function (e) { return e.status === 'Interested'; }).length;
    document.getElementById('enqConvertedCount').textContent = enquiriesList.filter(function (e) { return e.status === 'Converted'; }).length;
}

function renderEnquiriesTable() {
    var tbody = document.getElementById('enquiriesTableBody');
    if (!tbody) return;

    if (enquiriesList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="table-empty">No enquiries found</td></tr>';
        return;
    }

    tbody.innerHTML = enquiriesList.map(function (e) {
        var badgeClass = e.status === 'Converted' ? 'badge-success'
            : (e.status === 'Interested' ? 'badge-primary'
            : (e.status === 'Rejected' ? 'badge-danger' : 'badge-warning'));

        var convertBtn = e.status !== 'Converted'
            ? '<button class="btn btn-sm btn-success" onclick="openConvertModal(\'' + e.id + '\')" title="Convert to Student"><i class="fa-solid fa-user-plus"></i></button>'
            : '';

        var deleteBtn = enqRole === 'admin'
            ? '<button class="btn btn-sm btn-danger" onclick="deleteEnquiry(\'' + e.id + '\')" title="Delete"><i class="fa-solid fa-trash"></i></button>'
            : '';

        return '<tr>' +
            '<td><strong>' + escapeHtml(e.full_name) + '</strong></td>' +
            '<td><div>' + escapeHtml(e.email) + '</div><small class="text-muted">' + escapeHtml(e.phone || '—') + '</small></td>' +
            '<td>' + escapeHtml(e.training_centers ? e.training_centers.name : '—') + '</td>' +
            '<td>' + escapeHtml(e.courses ? e.courses.name : (e.subject || '—')) + '</td>' +
            '<td style="max-width:220px;"><small>' + escapeHtml(e.message || '—') + '</small></td>' +
            '<td><span class="badge ' + badgeClass + '">' + escapeHtml(e.status) + '</span></td>' +
            '<td>' + formatDate(e.created_at) + '</td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-secondary" onclick="editEnquiry(\'' + e.id + '\')" title="Edit"><i class="fa-solid fa-pen"></i></button>' +
            convertBtn + deleteBtn +
            '</div></td></tr>';
    }).join('');
}

function setupEnquiryEvents() {
    document.getElementById('addEnquiryBtn').addEventListener('click', function () { openEnquiryModal(); });

    var timer;
    document.getElementById('enqSearch').addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(loadEnquiries, 350);
    });
    document.getElementById('enqFilterBranch').addEventListener('change', loadEnquiries);
    document.getElementById('enqFilterStatus').addEventListener('change', loadEnquiries);

    document.getElementById('enquiryForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        await saveEnquiry();
    });

    document.getElementById('convertForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        await convertEnquiry();
    });

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closeEnquiryModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closeEnquiryModals(); });
    });
}

function closeEnquiryModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function openEnquiryModal(enq) {
    var modal = document.getElementById('enquiryModal');
    var form = document.getElementById('enquiryForm');
    form.reset();
    document.getElementById('enquiryId').value = '';

    if (enq) {
        document.getElementById('enquiryModalTitle').textContent = 'Update Enquiry';
        document.getElementById('enquiryId').value = enq.id;
        document.getElementById('enqName').value = enq.full_name || '';
        document.getElementById('enqEmail').value = enq.email || '';
        document.getElementById('enqPhone').value = enq.phone || '';
        document.getElementById('enqStatus').value = enq.status || 'New';
        document.getElementById('enqCenter').value = enq.center_id || '';
        document.getElementById('enqCourse').value = enq.course_id || '';
        document.getElementById('enqMessage').value = enq.message || '';
        document.getElementById('enqNotes').value = enq.notes || '';
    } else {
        document.getElementById('enquiryModalTitle').textContent = 'Add Walk-in Enquiry';
    }
    modal.classList.add('active');
}

function editEnquiry(id) {
    var enq = enquiriesList.find(function (e) { return e.id === id; });
    if (enq) openEnquiryModal(enq);
}

async function saveEnquiry() {
    var id = document.getElementById('enquiryId').value;
    var payload = {
        full_name: document.getElementById('enqName').value.trim(),
        email: document.getElementById('enqEmail').value.trim(),
        phone: document.getElementById('enqPhone').value.trim(),
        status: document.getElementById('enqStatus').value,
        center_id: document.getElementById('enqCenter').value || null,
        course_id: document.getElementById('enqCourse').value || null,
        message: document.getElementById('enqMessage').value.trim(),
        notes: document.getElementById('enqNotes').value.trim()
    };

    if (!payload.full_name || !payload.email) {
        showToast('Name and email are required', 'error');
        return;
    }

    try {
        if (id) {
            await apiRequest('/enquiries/' + id, { method: 'PUT', body: payload });
            showToast('Enquiry updated successfully', 'success');
        } else {
            await apiRequest('/enquiries', { method: 'POST', body: payload });
            showToast('Enquiry added successfully', 'success');
        }
        closeEnquiryModals();
        await loadEnquiries();
    } catch (err) {
        showToast(err.message || 'Failed to save enquiry', 'error');
    }
}

function openConvertModal(id) {
    var enq = enquiriesList.find(function (e) { return e.id === id; });
    if (!enq) return;
    document.getElementById('convertForm').reset();
    document.getElementById('convertEnquiryId').value = enq.id;
    document.getElementById('convertStudentName').textContent = enq.full_name;
    document.getElementById('convertCenter').value = enq.center_id || '';
    document.getElementById('convertCourse').value = enq.course_id || '';
    document.getElementById('convertCollege').value = enq.college_name || '';
    document.getElementById('convertModal').classList.add('active');
}

async function convertEnquiry() {
    var id = document.getElementById('convertEnquiryId').value;
    var payload = {
        center_id: document.getElementById('convertCenter').value || null,
        course_id: document.getElementById('convertCourse').value || null,
        batch_id: document.getElementById('convertBatch').value || null,
        college_name: document.getElementById('convertCollege').value.trim()
    };

    try {
        await apiRequest('/enquiries/' + id + '/convert', { method: 'POST', body: payload });
        showToast('Enquiry converted into Student!', 'success');
        closeEnquiryModals();
        await loadEnquiries();
    } catch (err) {
        showToast(err.message || 'Conversion failed', 'error');
    }
}

async function deleteEnquiry(id) {
    if (!confirm('Delete this enquiry?')) return;
    try {
        await apiRequest('/enquiries/' + id, { method: 'DELETE' });
        showToast('Enquiry deleted', 'success');
        await loadEnquiries();
    } catch (err) {
        showToast(err.message || 'Failed to delete enquiry', 'error');
    }
}

window.editEnquiry = editEnquiry;
window.openConvertModal = openConvertModal;
window.deleteEnquiry = deleteEnquiry;
