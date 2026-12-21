/* ============================================
   Admin Placement Management – JavaScript
   ============================================ */

var placementsList = [];
var applicationsList = [];
var placementRole = 'admin';

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute(['admin', 'staff']);
    if (!user) return;
    placementRole = user.profile.role;

    await loadPlacementCenters();
    await Promise.all([loadPlacements(), loadApplications()]);
    setupPlacementEvents();
});

async function loadPlacementCenters() {
    try {
        var centers = await apiRequest('/centers');
        ['plFilterBranch', 'plCenter'].forEach(function (id) {
            var sel = document.getElementById(id);
            sel.innerHTML = '<option value="">All Branches</option>';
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

async function loadPlacements() {
    try {
        var branch = document.getElementById('plFilterBranch').value;
        var query = branch ? '?center_id=' + branch : '';
        placementsList = await apiRequest('/placements' + query);
        renderPlacementsTable();
        populateOpportunityFilter();
    } catch (err) {
        showToast(err.message || 'Failed to load opportunities', 'error');
    }
}

function populateOpportunityFilter() {
    var sel = document.getElementById('appFilterOpportunity');
    var prev = sel.value;
    sel.innerHTML = '<option value="">All Companies</option>';
    placementsList.forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.company_name + ' – ' + p.job_role;
        sel.appendChild(opt);
    });
    sel.value = prev;
}

function renderPlacementsTable() {
    var tbody = document.getElementById('placementsTableBody');
    if (placementsList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="table-empty">No placement opportunities added yet.</td></tr>';
        return;
    }

    tbody.innerHTML = placementsList.map(function (p) {
        var badge = p.is_active !== false
            ? '<span class="badge badge-success">Active</span>'
            : '<span class="badge badge-warning">Closed</span>';
        var deleteBtn = placementRole === 'admin'
            ? '<button class="btn btn-sm btn-danger" onclick="deletePlacement(\'' + p.id + '\')"><i class="fa-solid fa-trash"></i></button>'
            : '';

        return '<tr>' +
            '<td><strong>' + escapeHtml(p.company_name) + '</strong><br><small class="text-muted">' + escapeHtml(p.location || '') + '</small></td>' +
            '<td>' + escapeHtml(p.job_role) + '</td>' +
            '<td>' + escapeHtml(p.package_lpa || '—') + '</td>' +
            '<td><small>' + escapeHtml(p.eligibility_criteria || 'Open') + (p.min_attendance > 0 ? ' (Att >= ' + p.min_attendance + '%)' : '') + '</small></td>' +
            '<td>' + escapeHtml(p.training_centers ? p.training_centers.name : 'All Branches') + '</td>' +
            '<td>' + (p.applicant_count || 0) + ' applied / <strong class="text-success">' + (p.selected_count || 0) + ' selected</strong></td>' +
            '<td>' + badge + '</td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-secondary" onclick="editPlacement(\'' + p.id + '\')"><i class="fa-solid fa-pen"></i></button>' +
            deleteBtn +
            '</div></td></tr>';
    }).join('');
}

async function loadApplications() {
    try {
        var params = [];
        var plId = document.getElementById('appFilterOpportunity').value;
        var status = document.getElementById('appFilterStatus').value;
        if (plId) params.push('placement_id=' + plId);
        if (status) params.push('status=' + encodeURIComponent(status));

        var query = params.length ? '?' + params.join('&') : '';
        applicationsList = await apiRequest('/placements/applications' + query);
        renderApplicationsTable();
    } catch (err) {
        showToast(err.message || 'Failed to load applications', 'error');
    }
}

function renderApplicationsTable() {
    var tbody = document.getElementById('applicationsTableBody');
    if (applicationsList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="table-empty">No student applications found.</td></tr>';
        return;
    }

    tbody.innerHTML = applicationsList.map(function (a) {
        var st = a.students || {};
        var pl = a.placements || {};
        var statusClass = a.status === 'Selected' ? 'badge-success'
            : (a.status === 'Shortlisted' ? 'badge-primary'
            : (a.status === 'Rejected' ? 'badge-danger' : 'badge-warning'));

        return '<tr>' +
            '<td><strong>' + escapeHtml(st.full_name || '—') + '</strong><br><small class="text-muted">' + escapeHtml(st.email || '') + '</small></td>' +
            '<td>' + escapeHtml(st.training_centers ? st.training_centers.name : '—') + '</td>' +
            '<td><strong>' + escapeHtml(pl.company_name || '—') + '</strong><br><small>' + escapeHtml(pl.job_role || '') + '</small></td>' +
            '<td>' + formatDate(a.applied_at) + '</td>' +
            '<td><span class="badge ' + statusClass + '">' + escapeHtml(a.status) + '</span></td>' +
            '<td><select class="filter-select" onchange="updateApplicationStatus(\'' + a.id + '\', this.value)">' +
            ['Applied', 'Shortlisted', 'Selected', 'Rejected'].map(function (opt) {
                return '<option value="' + opt + '"' + (a.status === opt ? ' selected' : '') + '>' + opt + '</option>';
            }).join('') +
            '</select></td></tr>';
    }).join('');
}

function setupPlacementEvents() {
    document.getElementById('addPlacementBtn').addEventListener('click', function () {
        document.getElementById('placementForm').reset();
        document.getElementById('placementId').value = '';
        document.getElementById('placementModalTitle').textContent = 'Add Placement Opportunity';
        document.getElementById('placementModal').classList.add('active');
    });

    document.getElementById('plFilterBranch').addEventListener('change', loadPlacements);
    document.getElementById('appFilterOpportunity').addEventListener('change', loadApplications);
    document.getElementById('appFilterStatus').addEventListener('change', loadApplications);

    document.getElementById('placementForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var id = document.getElementById('placementId').value;
        var payload = {
            company_name: document.getElementById('plCompany').value.trim(),
            job_role: document.getElementById('plRole').value.trim(),
            package_lpa: document.getElementById('plPackage').value.trim(),
            location: document.getElementById('plLocation').value.trim(),
            center_id: document.getElementById('plCenter').value || null,
            min_attendance: Number(document.getElementById('plMinAtt').value || 0),
            last_date: document.getElementById('plLastDate').value || null,
            is_active: document.getElementById('plActive').value === 'true',
            eligibility_criteria: document.getElementById('plEligibility').value.trim(),
            description: document.getElementById('plDesc').value.trim()
        };

        try {
            if (id) {
                await apiRequest('/placements/' + id, { method: 'PUT', body: payload });
                showToast('Opportunity updated', 'success');
            } else {
                await apiRequest('/placements', { method: 'POST', body: payload });
                showToast('Opportunity added', 'success');
            }
            closePlacementModals();
            await loadPlacements();
        } catch (err) {
            showToast(err.message || 'Failed to save opportunity', 'error');
        }
    });

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closePlacementModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closePlacementModals(); });
    });
}

function closePlacementModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function editPlacement(id) {
    var p = placementsList.find(function (item) { return item.id === id; });
    if (!p) return;
    document.getElementById('placementId').value = p.id;
    document.getElementById('plCompany').value = p.company_name || '';
    document.getElementById('plRole').value = p.job_role || '';
    document.getElementById('plPackage').value = p.package_lpa || '';
    document.getElementById('plLocation').value = p.location || '';
    document.getElementById('plCenter').value = p.center_id || '';
    document.getElementById('plMinAtt').value = p.min_attendance || 0;
    document.getElementById('plLastDate').value = p.last_date || '';
    document.getElementById('plActive').value = p.is_active === false ? 'false' : 'true';
    document.getElementById('plEligibility').value = p.eligibility_criteria || '';
    document.getElementById('plDesc').value = p.description || '';
    document.getElementById('placementModalTitle').textContent = 'Edit Placement Opportunity';
    document.getElementById('placementModal').classList.add('active');
}

async function updateApplicationStatus(appId, status) {
    try {
        await apiRequest('/placements/applications/' + appId, {
            method: 'PUT',
            body: { status: status }
        });
        showToast('Application status updated to ' + status, 'success');
        await Promise.all([loadApplications(), loadPlacements()]);
    } catch (err) {
        showToast(err.message || 'Failed to update status', 'error');
    }
}

async function deletePlacement(id) {
    if (!confirm('Delete this placement opportunity?')) return;
    try {
        await apiRequest('/placements/' + id, { method: 'DELETE' });
        showToast('Opportunity deleted', 'success');
        await Promise.all([loadPlacements(), loadApplications()]);
    } catch (err) {
        showToast(err.message || 'Failed to delete', 'error');
    }
}

window.editPlacement = editPlacement;
window.updateApplicationStatus = updateApplicationStatus;
window.deletePlacement = deletePlacement;
