/* ============================================
   Admin Fees & Receipt Management – JavaScript
   ============================================ */

var feeRecords = [];
var allStudentsForFees = [];
var feeRole = 'admin';

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute(['admin', 'staff']);
    if (!user) return;
    feeRole = user.profile.role;

    document.getElementById('payDate').value = new Date().toISOString().split('T')[0];

    await loadFeeDropdowns();
    await loadFees();
    setupFeeEvents();
});

async function loadFeeDropdowns() {
    try {
        var res = await Promise.all([
            apiRequest('/centers'),
            apiRequest('/students')
        ]);
        var centers = res[0] || [];
        allStudentsForFees = res[1] || [];

        var branchSel = document.getElementById('feeFilterBranch');
        branchSel.innerHTML = '<option value="">All Branches</option>';
        centers.forEach(function (c) {
            var opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.name;
            branchSel.appendChild(opt);
        });

        ['assignFeeStudent', 'payStudent'].forEach(function (id) {
            var sel = document.getElementById(id);
            sel.innerHTML = '<option value="">Select Student</option>';
            allStudentsForFees.forEach(function (s) {
                var opt = document.createElement('option');
                opt.value = s.id;
                opt.textContent = s.full_name + ' (' + (s.courses ? s.courses.name : 'No Course') + ')';
                sel.appendChild(opt);
            });
        });
    } catch (err) {
        console.error('Failed to load fee dropdowns:', err);
    }
}

async function loadFees() {
    try {
        var params = [];
        var branch = document.getElementById('feeFilterBranch').value;
        var status = document.getElementById('feeFilterStatus').value;
        var search = document.getElementById('feeSearch').value.trim();

        if (branch) params.push('center_id=' + branch);
        if (status) params.push('status=' + encodeURIComponent(status));
        if (search) params.push('search=' + encodeURIComponent(search));

        var query = params.length ? '?' + params.join('&') : '';
        feeRecords = await apiRequest('/fees' + query);
        renderFeeStats();
        renderFeesTable();
        renderPaymentsTable();
    } catch (err) {
        showToast(err.message || 'Failed to load fee records', 'error');
    }
}

function renderFeeStats() {
    var netTotal = 0, paidTotal = 0, pendingTotal = 0;
    feeRecords.forEach(function (f) {
        netTotal += Number(f.net_fee || 0);
        paidTotal += Number(f.paid_amount || 0);
        pendingTotal += Number(f.remaining_balance || 0);
    });
    document.getElementById('feeTotalExpected').textContent = formatCurrency(netTotal);
    document.getElementById('feeTotalCollected').textContent = formatCurrency(paidTotal);
    document.getElementById('feeTotalPending').textContent = formatCurrency(pendingTotal);
}

function renderFeesTable() {
    var tbody = document.getElementById('feesTableBody');
    if (feeRecords.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="table-empty">No student fee records yet. Click "Set Course Fee" or "Record Payment" to start.</td></tr>';
        return;
    }

    tbody.innerHTML = feeRecords.map(function (f) {
        var s = f.students || {};
        var badgeClass = f.fee_status === 'Paid' ? 'badge-success' : (f.fee_status === 'Partial' ? 'badge-primary' : 'badge-warning');
        var payBtn = f.fee_status !== 'Paid'
            ? '<button class="btn btn-sm btn-success" onclick="quickPay(\'' + f.student_id + '\', ' + f.remaining_balance + ')" title="Record Payment"><i class="fa-solid fa-indian-rupee-sign"></i> Pay</button>'
            : '';

        return '<tr>' +
            '<td><strong>' + escapeHtml(s.full_name || '—') + '</strong><br><small class="text-muted">' + escapeHtml(s.email || '') + '</small></td>' +
            '<td>' + escapeHtml((f.training_centers && f.training_centers.name) || (s.training_centers && s.training_centers.name) || '—') + '</td>' +
            '<td>' + escapeHtml((f.courses && f.courses.name) || (s.courses && s.courses.name) || '—') + '</td>' +
            '<td>' + formatCurrency(f.net_fee) + (f.discount > 0 ? '<br><small class="text-muted">Disc: ' + formatCurrency(f.discount) + '</small>' : '') + '</td>' +
            '<td class="text-success"><strong>' + formatCurrency(f.paid_amount) + '</strong></td>' +
            '<td class="text-danger"><strong>' + formatCurrency(f.remaining_balance) + '</strong></td>' +
            '<td><span class="badge ' + badgeClass + '">' + escapeHtml(f.fee_status) + '</span></td>' +
            '<td><div class="flex gap-sm">' +
            payBtn +
            '<button class="btn btn-sm btn-secondary" onclick="quickEditFee(\'' + f.student_id + '\', ' + f.total_fee + ', ' + f.discount + ')" title="Edit Fee"><i class="fa-solid fa-pen"></i></button>' +
            '</div></td></tr>';
    }).join('');
}

function renderPaymentsTable() {
    var tbody = document.getElementById('paymentsTableBody');
    var allPayments = [];
    feeRecords.forEach(function (f) {
        (f.payments || []).forEach(function (p) {
            allPayments.push({ payment: p, student: f.students || {} });
        });
    });

    allPayments.sort(function (a, b) {
        return String(b.payment.payment_date).localeCompare(String(a.payment.payment_date));
    });

    if (allPayments.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No payments recorded yet.</td></tr>';
        return;
    }

    tbody.innerHTML = allPayments.map(function (item) {
        var p = item.payment;
        var deleteBtn = feeRole === 'admin'
            ? '<button class="btn btn-sm btn-danger" onclick="deletePayment(\'' + p.id + '\')"><i class="fa-solid fa-trash"></i></button>'
            : '';
        return '<tr>' +
            '<td><strong>' + escapeHtml(p.receipt_number) + '</strong></td>' +
            '<td>' + escapeHtml(item.student.full_name || '—') + '</td>' +
            '<td>' + formatDate(p.payment_date) + '</td>' +
            '<td><strong>' + formatCurrency(p.amount) + '</strong></td>' +
            '<td>' + escapeHtml(p.payment_mode) + '</td>' +
            '<td>' + escapeHtml(p.remarks || '—') + '</td>' +
            '<td><div class="flex gap-sm">' +
            '<button class="btn btn-sm btn-secondary" onclick="viewReceipt(\'' + p.id + '\')"><i class="fa-solid fa-receipt"></i> Receipt</button>' +
            deleteBtn +
            '</div></td></tr>';
    }).join('');
}

function setupFeeEvents() {
    document.getElementById('assignFeeBtn').addEventListener('click', function () {
        document.getElementById('assignFeeForm').reset();
        document.getElementById('assignFeeModal').classList.add('active');
    });

    document.getElementById('recordPaymentBtn').addEventListener('click', function () {
        document.getElementById('paymentForm').reset();
        document.getElementById('payDate').value = new Date().toISOString().split('T')[0];
        document.getElementById('paymentModal').classList.add('active');
    });

    document.getElementById('assignFeeStudent').addEventListener('change', function () {
        var s = allStudentsForFees.find(function (st) { return st.id === this.value; }, this);
        if (s && s.courses && s.courses.fee) {
            document.getElementById('assignTotalFee').value = s.courses.fee;
        }
    });

    var timer;
    document.getElementById('feeSearch').addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(loadFees, 350);
    });
    document.getElementById('feeFilterBranch').addEventListener('change', loadFees);
    document.getElementById('feeFilterStatus').addEventListener('change', loadFees);

    document.getElementById('assignFeeForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
            await apiRequest('/fees/assign', {
                method: 'POST',
                body: {
                    student_id: document.getElementById('assignFeeStudent').value,
                    total_fee: Number(document.getElementById('assignTotalFee').value),
                    discount: Number(document.getElementById('assignDiscount').value || 0),
                    notes: document.getElementById('assignNotes').value.trim()
                }
            });
            showToast('Student fee updated!', 'success');
            closeFeeModals();
            await loadFees();
        } catch (err) {
            showToast(err.message || 'Failed to save fee', 'error');
        }
    });

    document.getElementById('paymentForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        try {
            var created = await apiRequest('/fees/payment', {
                method: 'POST',
                body: {
                    student_id: document.getElementById('payStudent').value,
                    amount: Number(document.getElementById('payAmount').value),
                    payment_date: document.getElementById('payDate').value,
                    payment_mode: document.getElementById('payMode').value,
                    total_fee: Number(document.getElementById('payDefaultTotal').value || 0) || undefined,
                    remarks: document.getElementById('payRemarks').value.trim()
                }
            });
            showToast('Payment recorded! Receipt #' + created.receipt_number, 'success');
            closeFeeModals();
            await loadFees();
            if (created.id) viewReceipt(created.id);
        } catch (err) {
            showToast(err.message || 'Failed to record payment', 'error');
        }
    });

    document.getElementById('printReceiptBtn').addEventListener('click', function () {
        var area = document.getElementById('printableReceiptArea');
        if (!area) return;
        var win = window.open('', '_blank', 'width=720,height=600');
        win.document.write('<html><head><title>Fee Receipt</title><style>body{font-family:Inter,Arial,sans-serif;padding:24px;} .profile-row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #eee;}</style></head><body>' + area.innerHTML + '</body></html>');
        win.document.close();
        win.focus();
        win.print();
    });

    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach(function (btn) {
        btn.addEventListener('click', closeFeeModals);
    });
    document.querySelectorAll('.modal-overlay').forEach(function (ov) {
        ov.addEventListener('click', function (e) { if (e.target === ov) closeFeeModals(); });
    });
}

function closeFeeModals() {
    document.querySelectorAll('.modal-overlay').forEach(function (m) { m.classList.remove('active'); });
}

function quickEditFee(studentId, totalFee, discount) {
    document.getElementById('assignFeeStudent').value = studentId;
    document.getElementById('assignTotalFee').value = totalFee || 0;
    document.getElementById('assignDiscount').value = discount || 0;
    document.getElementById('assignFeeModal').classList.add('active');
}

function quickPay(studentId, balance) {
    document.getElementById('paymentForm').reset();
    document.getElementById('payDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('payStudent').value = studentId;
    document.getElementById('payAmount').value = balance > 0 ? balance : '';
    document.getElementById('paymentModal').classList.add('active');
}

async function viewReceipt(paymentId) {
    try {
        var r = await apiRequest('/fees/receipt/' + paymentId);
        var centerName = (r.students && r.students.training_centers) ? r.students.training_centers.name : 'Streamline Tech';
        var courseName = (r.students && r.students.courses) ? r.students.courses.name : '—';

        document.getElementById('receiptContent').innerHTML =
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
            '<p style="margin-top:16px;font-size:0.8rem;color:var(--color-text-muted);text-align:center;">Authorized Receipt — Streamline Tech Training &amp; Internship ERP</p>' +
            '</div>';

        document.getElementById('receiptModal').classList.add('active');
    } catch (err) {
        showToast(err.message || 'Failed to load receipt', 'error');
    }
}

async function deletePayment(paymentId) {
    if (!confirm('Delete this payment record?')) return;
    try {
        await apiRequest('/fees/payment/' + paymentId, { method: 'DELETE' });
        showToast('Payment deleted', 'success');
        await loadFees();
    } catch (err) {
        showToast(err.message || 'Failed to delete payment', 'error');
    }
}

window.quickEditFee = quickEditFee;
window.quickPay = quickPay;
window.viewReceipt = viewReceipt;
window.deletePayment = deletePayment;
