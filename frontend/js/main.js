/* ============================================
   Streamline Tech – Main JavaScript
   Navigation, mobile menu, scroll effects,
   and shared ERP utilities
   ============================================ */

// ---- API Configuration ----
const API_ORIGIN = (window.APP_CONFIG && typeof window.APP_CONFIG.getBackendOrigin === 'function')
    ? window.APP_CONFIG.getBackendOrigin()
    : ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:')
        ? (window.location.port === '3000' ? window.location.origin : 'http://localhost:3000')
        : 'https://internship-project-backend-black.vercel.app');
const API_BASE = API_ORIGIN + '/api';

// ---- Mobile Menu Toggle ----
document.addEventListener('DOMContentLoaded', function () {
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileNav = document.getElementById('mobileNav');

    if (mobileMenuBtn && mobileNav) {
        mobileMenuBtn.addEventListener('click', function () {
            const isOpen = mobileNav.classList.toggle('active');
            mobileMenuBtn.innerHTML = isOpen
                ? '<i class="fa-solid fa-xmark"></i>'
                : '<i class="fa-solid fa-bars"></i>';
        });

        mobileNav.querySelectorAll('a').forEach(function (link) {
            link.addEventListener('click', function () {
                mobileNav.classList.remove('active');
                mobileMenuBtn.innerHTML = '<i class="fa-solid fa-bars"></i>';
            });
        });
    }

    // ---- Header scroll effect ----
    const header = document.getElementById('siteHeader');
    if (header) {
        window.addEventListener('scroll', function () {
            if (window.scrollY > 10) {
                header.classList.add('scrolled');
            } else {
                header.classList.remove('scrolled');
            }
        });
    }
});

// ---- Toast Notifications ----
function showToast(message, type) {
    type = type || 'info';
    var container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    var icons = {
        success: 'fa-circle-check',
        error: 'fa-circle-xmark',
        warning: 'fa-triangle-exclamation',
        info: 'fa-circle-info'
    };

    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    toast.innerHTML =
        '<i class="fa-solid ' + (icons[type] || icons.info) + '"></i>' +
        '<span>' + escapeHtml(message) + '</span>' +
        '<button class="toast-close" onclick="this.parentElement.remove()">' +
        '<i class="fa-solid fa-xmark"></i></button>';

    container.appendChild(toast);

    setTimeout(function () {
        toast.style.animation = 'toastOut 0.3s ease forwards';
        setTimeout(function () { toast.remove(); }, 300);
    }, 4000);
}

// ---- Security / Formatting Helpers ----
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatCurrency(amount) {
    var num = Number(amount || 0);
    return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// ---- Form Validation Helpers ----
function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function showFieldError(field, message) {
    clearFieldError(field);
    field.style.borderColor = 'var(--color-danger)';
    var errorEl = document.createElement('div');
    errorEl.className = 'form-error';
    errorEl.textContent = message;
    field.parentElement.appendChild(errorEl);
}

function clearFieldError(field) {
    field.style.borderColor = '';
    var existing = field.parentElement.querySelector('.form-error');
    if (existing) existing.remove();
}

// ---- API Helper ----
async function apiRequest(endpoint, options) {
    options = options || {};
    var token = localStorage.getItem('st_token') || sessionStorage.getItem('st_token');
    var headers = {
        'Content-Type': 'application/json'
    };

    if (token) {
        headers['Authorization'] = 'Bearer ' + token;
    }

    var config = {
        method: options.method || 'GET',
        headers: headers
    };

    if (options.body) {
        config.body = JSON.stringify(options.body);
    }

    var response = await fetch(API_BASE + endpoint, config);
    var data = await response.json().catch(function () { return {}; });

    if (!response.ok) {
        throw new Error(data.error || 'Request failed');
    }

    return data;
}

// ---- Format Date ----
function formatDate(dateStr) {
    if (!dateStr) return '—';
    var d = new Date(dateStr);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });
}

// ---- Get Initials ----
function getInitials(name) {
    if (!name) return '?';
    return name.split(' ').map(function (w) { return w[0]; }).join('').toUpperCase().slice(0, 2);
}

// ---- Smooth Scroll ----
document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
        var target = document.querySelector(this.getAttribute('href'));
        if (target) {
            e.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
});
