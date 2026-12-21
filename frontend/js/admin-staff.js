/* ============================================
   Admin HR, Staff & Role Management – JavaScript
   ============================================ */

var staffList = [];
var rolesList = [];

document.addEventListener('DOMContentLoaded', async function () {
    // Strictly Admin Only
    var user = await protectRoute('admin');
    if (!user) return;

    document.getElementById('staffAttDate').value = new Date().toISOString().split('T')[0];

    await loadStaffCenters();
    await Promise.all([loadStaff(), loadStaffAttendance(), loadRoles()]);
    setupStaffEvents();
});

async function loadStaffCenters() {
    try {
        var centers = await apiRequest('/centers');
        ['staffFilterBranch', 'staffAttBranch', 'staffCenter'].forEach(function (id) {
            var sel = document.getElementById(id);
            sel.innerHTML = '<option value="">' + (id === 'staffCenter' ? 'Select Branch' : 'All Branches') + '</option>';
            (centers || []).forEach(function (c) {
                var opt = document.createElement('option');
                opt.value = c.id;
                opt.textContent = c.name;
                sel.appendChild(opt);
            });
        });
    } catch (err) {
        console.error(err);
    }
}

async function loadStaff() {
    try {
        var branch = document.getElementById('staffFilterBranch').value;
        var query = branch ? '?center_id=' + branch : '';
        staffList = await apiRequest('/staff' + query);
        renderStaffTable();
    } catch (err) {
        showToast(err.message || 'Failed to load staff', 'error');
    }
}

function renderStaffTable() {
    var tbody = document.getElementById('staffTableBody');
    if (staffList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No staff members added yet.</td></tr>';
        return;
    }

    tbody.innerHTML = staffList.map(function (st) {
        var badge = st.status === 'active'
            ? '<span class="badge badge-success">Active</span>'
            : '<span class="badge badge-warning">Inactive</span>';
        return '<tr>' +
            '<td><strong>' + escapeHtml(st.full_name) + '</strong></td>' +
            '<td><div>' + escapeHtml(st.email) + '</div><small class="text-muted">' + escapeHtml(st.phone || '—') + '</small></td>' +
            '<td>' + escapeHtml(st.designation) + '</td>' +
            '<td>' + escapeHtml(st.training_centers ? st.training_centers.name : '—') + '</td>' +
            '<td>' + formatDate(st.joining_date) + '</td>' +
            '<td>' + badge + '</td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-secondary" onclick="editStaff(\'' + st.id + '\')"><i class="fa-solid fa-pen"></i></button>' +
            '<button class="btn btn-sm btn-danger" onclick="deleteStaff(\'' + st.id + '\')"><i class="fa-solid fa-trash"></i></button>' +
            '</div></td></tr>';
    }).join('');
}

async function loadStaffAttendance() {
    try {
        var date = document.getElementById('staffAttDate').value;
        var branch = document.getElementById('staffAttBranch').value;
        var params = ['date=' + encodeURIComponent(date)];
        if (branch) params.push('center_id=' + branch);

        var rows = await apiRequest('/staff/attendance?' + params.join('&'));
        var tbody = document.getElementById('staffAttBody');

        if (!rows || rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="table-empty">No active staff found.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map(function (st) {
            return '<tr data-staff-id="' + st.id + '">' +
                '<td><strong>' + escapeHtml(st.full_name) + '</strong></td>' +
                '<td>' + escapeHtml(st.designation) + '</td>' +
                '<td>' + escapeHtml(st.training_centers ? st.training_centers.name : '—') + '</td>' +
                '<td><select class="filter-select staff-att-select">' +
                '<option value="">Select</option>' +
                '<option value="present"' + (st.attendance_status === 'present' ? ' selected' : '') + '>Present</option>' +
                '<option value="absent"' + (st.attendance_status === 'absent' ? ' selected' : '') + '>Absent</option>' +
                '<option value="leave"' + (st.attendance_status === 'leave' ? ' selected' : '') + '>Leave</option>' +
                '</select></td></tr>';
        }).join('');
    } catch (err) {
        showToast(err.message || 'Failed to load staff attendance', 'error');
    }
}

async function saveStaffAttendance() {
    var date = document.getElementById('staffAttDate').value;
    var records = [];
    document.querySelectorAll('#staffAttBody tr[data-staff-id]').forEach(function (row) {
        var val = row.querySelector('.staff-att-select').value;
        if (val) {
            records.push({ staff_id: row.dataset.staffId, date: date, status: val });
        }
    });

    if (records.length === 0) {
        showToast('Select attendance for at least one staff member', 'warning');
        return;
    }

    try {
        await apiRequest('/staff/attendance', { method: 'POST', body: { records: records } });
        showToast('Staff attendance saved!', 'success');
    } catch (err) {
        showToast(err.message || 'Failed to save staff attendance', 'error');
    }
}

async function loadRoles() {
    try {
        rolesList = await apiRequest('/staff/roles');
        var tbody = document.getElementById('rolesTableBody');
        if (rolesList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="table-empty">No user profiles found.</td></tr>';
            return;
        }

        tbody.innerHTML = rolesList.map(function (u) {
            var badge = u.role === 'admin' ? 'badge-dark' : (u.role === 'staff' ? 'badge-primary' : 'badge-success');
            var control = u.is_super_admin
                ? '<span class="text-muted">Protected Superuser</span>'
                : '<select class="filter-select" onchange="changeUserRole(\'' + u.id + '\', this.value)">' +
                  '<option value="student"' + (u.role === 'student' ? ' selected' : '') + '>Student</option>' +
                  '<option value="staff"' + (u.role === 'staff' ? ' selected' : '') + '>Staff</option>' +
                  '</select>';

            return '<tr>' +
                '<td><strong>' + escapeHtml(u.full_name || '—') + '</strong></td>' +
                '<td>' + escapeHtml(u.email) + '</td>' +
                '<td><span class="badge ' + badge + '">' + escapeHtml(u.role) + '</span></td>' +
                '<td>' + control + '</td></tr>';
        }).join('');
    } catch (err) {
        console.error(err);
    }
}

async function changeUserRole(userId, role) {
    try {
        await apiRequest('/staff/roles/' + userId, { method: 'PUT', body: { role: role } });
        showToast('User role updated to ' + role, 'success');
        await loadRoles();
    } catch (err) {
        showToast(err.message || 'Failed to update role', 'error');
        await loadRoles();
    }
}

function setupStaffEvents() {
    document.getElementById('addStaffBtn').addEventListener('click', function () {
        document.getElementById('staffForm').reset();
        document.getElementById('staffId').value = '';
        document.getElementById('staffJoiningDate').value = new Date().toISOString().split('T')[0];
        var pwdGroup = document.getElementById('staffPasswordGroup');
        if (pwdGroup) pwdGroup.classList.remove('hidden');
        document.getElementById('staffModalTitle').textContent = 'Add Staff Member';
        document.getElementById('staffModal').classList.add('active');
    });

    document.getElementById('staffFilterBranch').addEventListener('change', loadStaff);
    document.getElementById('loadStaffAttBtn').addEventListener('click', loadStaffAttendance);
    document.getElementById('saveStaffAttBtn').addEventListener('click', saveStaffAttendance);

    document.getElementById('staffForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var id = document.getElementById('staffId').value;
        var passwordEl = document.getElementById('staffPassword');
        var passwordVal = passwordEl ? passwordEl.value : '';

        if (!id && passwordVal && passwordVal.length < 8) {
            showToast('Initial staff password must be at least 8 characters', 'error');
            return;
        }

        var payload = {
            full_name: document.getElementById('staffName').value.trim(),
            email: document.getElementById('staffEmail').value.trim(),
            phone: document.getElementById('staffPhone').value.trim(),
            designation: document.getElementById('staffDesignation').value.trim(),
            center_id: document.getElementById('staffCenter').value || null,
            joining_date: document.getElementById('staffJoiningDate').value || null,
            status: document.getElementById('staffStatus').value
        };
        if (!id && passwordVal) {
            payload.password = passwordVal;
        }

        try {
            if (id) {
                await apiRequest('/staff/' + id, { method: 'PUT', body: payload });
                showToast('Staff updated', 'success');
            } else {
                await apiRequest('/staff', { method: 'POST', body: payload });
                showToast('Staff added', 'success');
            }
            closeStaffModals();
            await Promise.all([loadStaff(), loadStaffAttendance(), loadRoles()]);
        } catch (err) {
            showToast(err.message || 'Failed to save staff', 'error');
        }
    });

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closeStaffModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closeStaffModals(); });
    });
}

function closeStaffModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function editStaff(id) {
    var st = staffList.find(function (item) { return item.id === id; });
    if (!st) return;
    document.getElementById('staffId').value = st.id;
    document.getElementById('staffName').value = st.full_name || '';
    document.getElementById('staffEmail').value = st.email || '';
    document.getElementById('staffPhone').value = st.phone || '';
    document.getElementById('staffDesignation').value = st.designation || '';
    document.getElementById('staffCenter').value = st.center_id || '';
    document.getElementById('staffJoiningDate').value = st.joining_date || '';
    document.getElementById('staffStatus').value = st.status || 'active';
    var pwdGroup = document.getElementById('staffPasswordGroup');
    if (pwdGroup) pwdGroup.classList.add('hidden');
    document.getElementById('staffModalTitle').textContent = 'Edit Staff Member';
    document.getElementById('staffModal').classList.add('active');
}

async function deleteStaff(id) {
    if (!confirm('Delete this staff record?')) return;
    try {
        await apiRequest('/staff/' + id, { method: 'DELETE' });
        showToast('Staff deleted', 'success');
        await Promise.all([loadStaff(), loadStaffAttendance(), loadRoles()]);
    } catch (err) {
        showToast(err.message || 'Failed to delete staff', 'error');
    }
}

window.editStaff = editStaff;
window.deleteStaff = deleteStaff;
window.changeUserRole = changeUserRole;
