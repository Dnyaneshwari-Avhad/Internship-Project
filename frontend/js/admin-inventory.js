/* ============================================
   Admin Inventory Management – JavaScript
   ============================================ */

var inventoryList = [];
var invRole = 'admin';

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute(['admin', 'staff']);
    if (!user) return;
    invRole = user.profile.role;

    await loadInvCenters();
    await loadInventory();
    setupInvEvents();
});

async function loadInvCenters() {
    try {
        var centers = await apiRequest('/centers');
        ['invFilterBranch', 'invCenter'].forEach(function (id) {
            var sel = document.getElementById(id);
            sel.innerHTML = '<option value="">' + (id === 'invCenter' ? 'Select Branch' : 'All Branches') + '</option>';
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

async function loadInventory() {
    try {
        var params = [];
        var branch = document.getElementById('invFilterBranch').value;
        var cond = document.getElementById('invFilterCondition').value;
        var search = document.getElementById('invSearch').value.trim();

        if (branch) params.push('center_id=' + branch);
        if (cond) params.push('condition=' + encodeURIComponent(cond));
        if (search) params.push('search=' + encodeURIComponent(search));

        var query = params.length ? '?' + params.join('&') : '';
        inventoryList = await apiRequest('/inventory' + query);
        renderInventoryTable();
    } catch (err) {
        showToast(err.message || 'Failed to load inventory', 'error');
    }
}

function renderInventoryTable() {
    var tbody = document.getElementById('inventoryTableBody');
    if (inventoryList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No inventory items added yet.</td></tr>';
        return;
    }

    tbody.innerHTML = inventoryList.map(function (item) {
        var badge = item.condition === 'New' || item.condition === 'Good' ? 'badge-success'
            : (item.condition === 'Needs Repair' ? 'badge-warning' : 'badge-danger');
        var deleteBtn = invRole === 'admin'
            ? '<button class="btn btn-sm btn-danger" onclick="deleteInv(\'' + item.id + '\')"><i class="fa-solid fa-trash"></i></button>'
            : '';

        return '<tr>' +
            '<td><strong>' + escapeHtml(item.item_name) + '</strong></td>' +
            '<td>' + escapeHtml(item.category || '—') + '</td>' +
            '<td>' + escapeHtml(item.training_centers ? item.training_centers.name : '—') + '</td>' +
            '<td><div class="flex items-center gap-sm">' +
            '<button class="btn btn-sm btn-secondary" onclick="adjustStock(\'' + item.id + '\', -1)" title="Decrease">-</button>' +
            '<strong>' + item.quantity + '</strong>' +
            '<button class="btn btn-sm btn-secondary" onclick="adjustStock(\'' + item.id + '\', 1)" title="Increase">+</button>' +
            '</div></td>' +
            '<td><span class="badge ' + badge + '">' + escapeHtml(item.condition) + '</span></td>' +
            '<td><small>' + escapeHtml(item.notes || '—') + '</small></td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-secondary" onclick="editInv(\'' + item.id + '\')"><i class="fa-solid fa-pen"></i></button>' +
            deleteBtn +
            '</div></td></tr>';
    }).join('');
}

function setupInvEvents() {
    document.getElementById('addInvBtn').addEventListener('click', function () {
        document.getElementById('invForm').reset();
        document.getElementById('invId').value = '';
        document.getElementById('invQty').value = 1;
        document.getElementById('invCondition').value = 'Good';
        document.getElementById('invModalTitle').textContent = 'Add Inventory Item';
        document.getElementById('invModal').classList.add('active');
    });

    var timer;
    document.getElementById('invSearch').addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(loadInventory, 350);
    });
    document.getElementById('invFilterBranch').addEventListener('change', loadInventory);
    document.getElementById('invFilterCondition').addEventListener('change', loadInventory);

    document.getElementById('invForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var id = document.getElementById('invId').value;
        var payload = {
            item_name: document.getElementById('invName').value.trim(),
            category: document.getElementById('invCategory').value.trim(),
            quantity: parseInt(document.getElementById('invQty').value, 10),
            center_id: document.getElementById('invCenter').value || null,
            condition: document.getElementById('invCondition').value,
            notes: document.getElementById('invNotes').value.trim()
        };

        try {
            if (id) {
                await apiRequest('/inventory/' + id, { method: 'PUT', body: payload });
                showToast('Item updated', 'success');
            } else {
                await apiRequest('/inventory', { method: 'POST', body: payload });
                showToast('Item added', 'success');
            }
            closeInvModals();
            await loadInventory();
        } catch (err) {
            showToast(err.message || 'Failed to save item', 'error');
        }
    });

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closeInvModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closeInvModals(); });
    });
}

function closeInvModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function editInv(id) {
    var item = inventoryList.find(function (i) { return i.id === id; });
    if (!item) return;
    document.getElementById('invId').value = item.id;
    document.getElementById('invName').value = item.item_name || '';
    document.getElementById('invCategory').value = item.category || '';
    document.getElementById('invQty').value = item.quantity;
    document.getElementById('invCenter').value = item.center_id || '';
    document.getElementById('invCondition').value = item.condition || 'Good';
    document.getElementById('invNotes').value = item.notes || '';
    document.getElementById('invModalTitle').textContent = 'Edit Inventory Item';
    document.getElementById('invModal').classList.add('active');
}

async function adjustStock(id, delta) {
    var item = inventoryList.find(function (i) { return i.id === id; });
    if (!item) return;
    var nextQty = Math.max(0, Number(item.quantity) + delta);
    try {
        await apiRequest('/inventory/' + id, {
            method: 'PUT',
            body: {
                item_name: item.item_name,
                category: item.category,
                quantity: nextQty,
                center_id: item.center_id,
                condition: item.condition,
                notes: item.notes
            }
        });
        await loadInventory();
    } catch (err) {
        showToast(err.message || 'Failed to update stock', 'error');
    }
}

async function deleteInv(id) {
    if (!confirm('Delete this asset from inventory?')) return;
    try {
        await apiRequest('/inventory/' + id, { method: 'DELETE' });
        showToast('Item deleted', 'success');
        await loadInventory();
    } catch (err) {
        showToast(err.message || 'Failed to delete item', 'error');
    }
}

window.editInv = editInv;
window.adjustStock = adjustStock;
window.deleteInv = deleteInv;
