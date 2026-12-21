/* ============================================
   Staff Dashboard – JavaScript
   Operational stats, attendance chart & recent enquiries
   ============================================ */

document.addEventListener('DOMContentLoaded', async function () {
    var user = await protectRoute('staff');
    if (!user) return;

    var nameEl = document.getElementById('staffWelcomeName');
    if (nameEl && user.profile) {
        nameEl.textContent = user.profile.full_name || user.user.email || 'Staff Member';
    }

    await Promise.all([
        loadStaffDashboardStats(),
        loadStaffAttendanceChart(),
        loadStaffRecentEnquiries()
    ]);
});

async function loadStaffDashboardStats() {
    try {
        var results = await Promise.all([
            apiRequest('/dashboard/stats'),
            apiRequest('/enquiries?status=New').catch(function () { return []; })
        ]);
        var stats = results[0] || {};
        var newEnq = results[1] || [];

        document.getElementById('staffTotalStudents').textContent = stats.active_students || 0;
        document.getElementById('staffTotalBatches').textContent = stats.total_batches || 0;
        document.getElementById('staffTodayAttendance').textContent = stats.today_attendance || 0;
        document.getElementById('staffNewEnquiries').textContent = newEnq.length;
    } catch (err) {
        console.error('Failed to load staff stats:', err);
    }
}

async function loadStaffAttendanceChart() {
    try {
        var chartData = await apiRequest('/dashboard/attendance-chart');
        var ctx = document.getElementById('staffAttendanceChart');
        if (!ctx) return;

        new Chart(ctx, {
            type: 'bar',
            data: {
                labels: chartData.map(function (d) { return formatDate(d.date); }),
                datasets: [
                    { label: 'Present', data: chartData.map(function (d) { return d.present; }), backgroundColor: '#3A9D78', borderRadius: 6 },
                    { label: 'Absent', data: chartData.map(function (d) { return d.absent; }), backgroundColor: '#D95D5D', borderRadius: 6 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } }
            }
        });
    } catch (err) {
        console.error('Failed to load staff attendance chart:', err);
    }
}

async function loadStaffRecentEnquiries() {
    try {
        var list = await apiRequest('/enquiries');
        var tbody = document.getElementById('staffRecentEnquiries');
        if (!tbody) return;

        var recent = (list || []).slice(0, 5);
        if (recent.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="table-empty">No enquiries yet.</td></tr>';
            return;
        }

        tbody.innerHTML = recent.map(function (e) {
            return '<tr>' +
                '<td><strong>' + escapeHtml(e.full_name) + '</strong></td>' +
                '<td>' + escapeHtml(e.email) + '</td>' +
                '<td>' + escapeHtml(e.training_centers ? e.training_centers.name : '—') + '</td>' +
                '<td><span class="badge badge-primary">' + escapeHtml(e.status) + '</span></td>' +
                '<td>' + formatDate(e.created_at) + '</td>' +
                '</tr>';
        }).join('');
    } catch (err) {
        console.error('Failed to load recent enquiries:', err);
    }
}
