/* ============================================
   Admin Reports & Analytics – JavaScript
   ============================================ */

var branchChartInst = null;
var attChartInst = null;
var placementChartInst = null;
var feesChartInst = null;

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute(['admin', 'staff']);
    if (!user) return;

    await loadReportBranches();
    await loadReports();
    setupReportEvents();
});

async function loadReportBranches() {
    try {
        var centers = await apiRequest('/centers');
        var sel = document.getElementById('repFilterBranch');
        sel.innerHTML = '<option value="">All Branches</option>';
        (centers || []).forEach(function (c) {
            var opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = c.name;
            sel.appendChild(opt);
        });
    } catch (err) {
        console.error(err);
    }
}

function setupReportEvents() {
    document.getElementById('applyReportFilterBtn').addEventListener('click', loadReports);
    document.getElementById('resetReportFilterBtn').addEventListener('click', function () {
        document.getElementById('repFilterBranch').value = '';
        document.getElementById('repStartDate').value = '';
        document.getElementById('repEndDate').value = '';
        loadReports();
    });
}

async function loadReports() {
    try {
        var params = [];
        var branch = document.getElementById('repFilterBranch').value;
        var start = document.getElementById('repStartDate').value;
        var end = document.getElementById('repEndDate').value;

        if (branch) params.push('center_id=' + branch);
        if (start) params.push('start_date=' + start);
        if (end) params.push('end_date=' + end);

        var query = params.length ? '?' + params.join('&') : '';
        var data = await apiRequest('/dashboard/reports' + query);

        renderSummaryKpis(data.summary || {});
        renderBranchTable(data.branch_comparison || []);
        renderCharts(data);
    } catch (err) {
        showToast(err.message || 'Failed to load reports', 'error');
    }
}

function renderSummaryKpis(s) {
    document.getElementById('repTotalStudents').textContent = s.total_students || 0;
    document.getElementById('repTotalEnquiries').textContent = s.total_enquiries || 0;
    document.getElementById('repConverted').textContent = s.converted_enquiries || 0;
    document.getElementById('repFeesCollected').textContent = formatCurrency(s.fees_collected || 0);
    document.getElementById('repPendingFees').textContent = formatCurrency(s.pending_fees || 0);
    document.getElementById('repAttendanceRate').textContent = (s.attendance_rate || 0) + '%';
    document.getElementById('repSelectedPlacements').textContent = s.selected_placements || 0;
}

function renderBranchTable(rows) {
    var tbody = document.getElementById('branchReportBody');
    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="table-empty">No branch data available.</td></tr>';
        return;
    }

    tbody.innerHTML = rows.map(function (b) {
        return '<tr>' +
            '<td><strong>' + escapeHtml(b.center_name) + '</strong></td>' +
            '<td>' + b.active_students + ' / ' + b.total_students + '</td>' +
            '<td>' + b.total_enquiries + '</td>' +
            '<td class="text-success"><strong>' + formatCurrency(b.fees_collected) + '</strong></td>' +
            '<td class="text-danger"><strong>' + formatCurrency(b.pending_fees) + '</strong></td>' +
            '<td>' + b.staff_count + '</td>' +
            '</tr>';
    }).join('');
}

function destroyChart(inst) {
    if (inst) inst.destroy();
}

function renderCharts(data) {
    var branches = data.branch_comparison || [];
    var branchLabels = branches.map(function (b) { return b.center_name; });

    destroyChart(branchChartInst);
    branchChartInst = new Chart(document.getElementById('branchChart'), {
        type: 'bar',
        data: {
            labels: branchLabels,
            datasets: [
                { label: 'Students', data: branches.map(function (b) { return b.total_students; }), backgroundColor: '#243B53', borderRadius: 6 },
                { label: 'Enquiries', data: branches.map(function (b) { return b.total_enquiries; }), backgroundColor: '#5B8DEF', borderRadius: 6 }
            ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, grid: { color: '#F0F4F8' }, ticks: { stepSize: 1 } }, x: { grid: { display: false } } } }
    });

    var att = data.attendance_trend || [];
    destroyChart(attChartInst);
    attChartInst = new Chart(document.getElementById('repAttendanceChart'), {
        type: 'line',
        data: {
            labels: att.map(function (d) { return formatDate(d.date); }),
            datasets: [
                { label: 'Present', data: att.map(function (d) { return d.present; }), borderColor: '#3A9D78', backgroundColor: 'rgba(58,157,120,0.12)', fill: true, tension: 0.35 },
                { label: 'Absent', data: att.map(function (d) { return d.absent; }), borderColor: '#D95D5D', backgroundColor: 'rgba(217,93,93,0.10)', fill: true, tension: 0.35 }
            ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, grid: { color: '#F0F4F8' }, ticks: { stepSize: 1 } }, x: { grid: { display: false } } } }
    });

    var pl = data.placement_stats || {};
    destroyChart(placementChartInst);
    placementChartInst = new Chart(document.getElementById('placementChart'), {
        type: 'doughnut',
        data: {
            labels: ['Applied', 'Shortlisted', 'Selected', 'Rejected'],
            datasets: [{
                data: [pl.Applied || 0, pl.Shortlisted || 0, pl.Selected || 0, pl.Rejected || 0],
                backgroundColor: ['#E6A23C', '#5B8DEF', '#3A9D78', '#D95D5D'],
                borderWidth: 2,
                borderColor: '#FFFFFF'
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    destroyChart(feesChartInst);
    feesChartInst = new Chart(document.getElementById('feesChart'), {
        type: 'bar',
        data: {
            labels: branchLabels,
            datasets: [
                { label: 'Collected (₹)', data: branches.map(function (b) { return b.fees_collected; }), backgroundColor: '#3A9D78', borderRadius: 6 },
                { label: 'Pending (₹)', data: branches.map(function (b) { return b.pending_fees; }), backgroundColor: '#E6A23C', borderRadius: 6 }
            ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, grid: { color: '#F0F4F8' } }, x: { grid: { display: false } } } }
    });
}
