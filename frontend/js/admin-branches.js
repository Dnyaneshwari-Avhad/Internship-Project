/* ============================================
   Admin Branch Management – JavaScript
   ============================================ */

var branchesList = [];
var branchRole = 'admin';

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute('admin');
    if (!user) return;
    branchRole = user.profile.role;

    await loadBranches();
    setupBranchEvents();
});

async function loadBranches() {
    try {
        branchesList = await apiRequest('/centers/details');
        renderBranchCards();
        renderBranchesTable();
    } catch (err) {
        showToast(err.message || 'Failed to load branches', 'error');
    }
}

function renderBranchCards() {
    var container = document.getElementById('branchSummaryCards');
    if (!container) return;

    container.innerHTML = branchesList.map(function (b) {
        return '<div class="stat-card">' +
            '<div class="stat-icon blue"><i class="fa-solid fa-building"></i></div>' +
            '<div class="stat-info">' +
            '<h3>' + b.active_students + ' <small style="font-size:0.85rem;font-weight:500;">students</small></h3>' +
            '<p><strong>' + escapeHtml(b.name) + '</strong></p>' +
            '<small class="text-muted">' + b.active_batches + ' active batches · ' + b.total_staff + ' staff</small>' +
            '</div></div>';
    }).join('');
}

function renderBranchesTable() {
    var tbody = document.getElementById('branchesTableBody');
    if (!tbody) return;

    if (branchesList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="table-empty">No branches found</td></tr>';
        return;
    }

    tbody.innerHTML = branchesList.map(function (b) {
        var badge = b.is_active !== false
            ? '<span class="badge badge-success">Active</span>'
            : '<span class="badge badge-warning">Inactive</span>';

        var adminActions = branchRole === 'admin'
            ? '<button class="btn btn-sm btn-secondary" onclick="editBranch(\'' + b.id + '\')" title="Edit"><i class="fa-solid fa-pen"></i></button>' +
              '<button class="btn btn-sm btn-danger" onclick="deleteBranch(\'' + b.id + '\')" title="Delete"><i class="fa-solid fa-trash"></i></button>'
            : '';

        return '<tr>' +
            '<td><strong>' + escapeHtml(b.name) + '</strong></td>' +
            '<td>' + escapeHtml(b.address || b.city || '—') + '</td>' +
            '<td>' + escapeHtml(b.phone || '—') + '</td>' +
            '<td>' + escapeHtml(b.manager_name || '—') + '</td>' +
            '<td>' + b.active_students + ' / ' + b.total_students + '</td>' +
            '<td>' + b.active_batches + ' / ' + b.total_batches + '</td>' +
            '<td>' + badge + '</td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-outline" onclick="viewBranchDetails(\'' + b.id + '\')" title="View Students & Batches"><i class="fa-solid fa-eye"></i></button>' +
            adminActions +
            '</div></td></tr>';
    }).join('');
}

function setupBranchEvents() {
    var addBtn = document.getElementById('addBranchBtn');
    if (addBtn) {
        addBtn.addEventListener('click', function () { openBranchModal(); });
    }

    var form = document.getElementById('branchForm');
    if (form) {
        form.addEventListener('submit', async function (e) {
            e.preventDefault();
            await saveBranch();
        });
    }

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closeBranchModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closeBranchModals(); });
    });
}

function closeBranchModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function openBranchModal(branch) {
    var modal = document.getElementById('branchModal');
    var form = document.getElementById('branchForm');
    var title = document.getElementById('branchModalTitle');
    form.reset();
    document.getElementById('branchId').value = '';

    if (branch) {
        title.textContent = 'Edit Branch';
        document.getElementById('branchId').value = branch.id;
        document.getElementById('branchName').value = branch.name || '';
        document.getElementById('branchCity').value = branch.city || 'Nashik';
        document.getElementById('branchAddress').value = branch.address || '';
        document.getElementById('branchPhone').value = branch.phone || '';
        document.getElementById('branchEmail').value = branch.email || '';
        document.getElementById('branchManager').value = branch.manager_name || '';
        document.getElementById('branchActive').value = branch.is_active === false ? 'false' : 'true';
    } else {
        title.textContent = 'Add Branch';
        document.getElementById('branchCity').value = 'Nashik';
    }
    modal.classList.add('active');
}

function editBranch(id) {
    var b = branchesList.find(function (item) { return item.id === id; });
    if (b) openBranchModal(b);
}

async function saveBranch() {
    var id = document.getElementById('branchId').value;
    var payload = {
        name: document.getElementById('branchName').value.trim(),
        city: document.getElementById('branchCity').value.trim(),
        address: document.getElementById('branchAddress').value.trim(),
        phone: document.getElementById('branchPhone').value.trim(),
        email: document.getElementById('branchEmail').value.trim(),
        manager_name: document.getElementById('branchManager').value.trim(),
        is_active: document.getElementById('branchActive').value === 'true'
    };

    if (!payload.name) {
        showToast('Branch name is required', 'error');
        return;
    }

    try {
        if (id) {
            await apiRequest('/centers/' + id, { method: 'PUT', body: payload });
            showToast('Branch updated successfully', 'success');
        } else {
            await apiRequest('/centers', { method: 'POST', body: payload });
            showToast('Branch added successfully', 'success');
        }
        closeBranchModals();
        await loadBranches();
    } catch (err) {
        showToast(err.message || 'Failed to save branch', 'error');
    }
}

async function deleteBranch(id) {
    if (!confirm('Delete this branch? Records linked to it will become unassigned.')) return;
    try {
        await apiRequest('/centers/' + id, { method: 'DELETE' });
        showToast('Branch deleted', 'success');
        await loadBranches();
    } catch (err) {
        showToast(err.message || 'Failed to delete branch', 'error');
    }
}

async function viewBranchDetails(id) {
    var b = branchesList.find(function (item) { return item.id === id; });
    var modal = document.getElementById('branchDetailsModal');
    var title = document.getElementById('branchDetailsTitle');
    var body = document.getElementById('branchDetailsBody');
    title.textContent = (b ? b.name : 'Branch') + ' — Students & Batches';
    body.innerHTML = '<p class="text-muted">Loading branch records...</p>';
    modal.classList.add('active');

    try {
        var results = await Promise.all([
            apiRequest('/students?center_id=' + id),
            apiRequest('/batches?center_id=' + id)
        ]);
        var students = results[0] || [];
        var batches = results[1] || [];

        var batchHtml = batches.length
            ? batches.map(function (bt) {
                return '<li>' + escapeHtml(bt.name) + ' (' + escapeHtml(bt.courses ? bt.courses.name : '—') + ') · ' + escapeHtml(bt.timing || 'TBA') + '</li>';
            }).join('')
            : '<li class="text-muted">No batches in this branch.</li>';

        var studentHtml = students.length
            ? students.slice(0, 15).map(function (st) {
                return '<li>' + escapeHtml(st.full_name) + ' — <small>' + escapeHtml(st.courses ? st.courses.name : 'No course') + '</small></li>';
            }).join('')
            : '<li class="text-muted">No students enrolled in this branch.</li>';

        body.innerHTML =
            '<h4 style="margin-bottom:8px;">Batches (' + batches.length + ')</h4>' +
            '<ul style="margin-bottom:16px;padding-left:18px;list-style:disc;">' + batchHtml + '</ul>' +
            '<h4 style="margin-bottom:8px;">Students (' + students.length + ')</h4>' +
            '<ul style="padding-left:18px;list-style:disc;">' + studentHtml + '</ul>';
    } catch (err) {
        body.innerHTML = '<p class="text-danger">Failed to load branch records.</p>';
    }
}

window.editBranch = editBranch;
window.deleteBranch = deleteBranch;
window.viewBranchDetails = viewBranchDetails;
