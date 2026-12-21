const supabase = require('../config/supabase');

/**
 * Returns normalized list of authorized admin emails from ADMIN_EMAIL / ADMIN_EMAILS env vars.
 * Supports comma, semicolon, or newline-separated values for multiple admins.
 */
function getAuthorizedAdminEmails() {
    const raw = [process.env.ADMIN_EMAIL, process.env.ADMIN_EMAILS]
        .filter(Boolean)
        .join(',');

    return raw
        .split(/[,;\n]+/)
        .map(email => email.replace(/^["'\s]+|["'\s]+$/g, '').toLowerCase())
        .filter(Boolean);
}

function isAuthorizedAdminEmail(email) {
    if (!email) return false;
    const authorized = getAuthorizedAdminEmails();
    return authorized.includes(email.trim().toLowerCase());
}

/**
 * Authoritatively resolves a user's role from ADMIN_EMAIL allowlist and the database (`profiles` + `staff`).
 * Admin access is strictly restricted to emails currently listed in ADMIN_EMAIL / ADMIN_EMAILS.
 */
async function resolveAuthoritativeRole(email, dbProfileRole) {
    const cleanEmail = (email || '').trim().toLowerCase();
    const normalizedDbRole = String(dbProfileRole || '').trim().toLowerCase();

    if (isAuthorizedAdminEmail(cleanEmail)) {
        return 'admin';
    }

    if (normalizedDbRole === 'staff') {
        return 'staff';
    }

    // Check if an active staff record exists for this email in the `staff` table
    if (cleanEmail) {
        const { data: staffRow } = await supabase
            .from('staff')
            .select('id, status')
            .eq('email', cleanEmail)
            .eq('status', 'active')
            .maybeSingle();

        if (staffRow) {
            return 'staff';
        }
    }

    return 'student';
}

async function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing or invalid authorization token' });
    }

    const token = authHeader.split(' ')[1];

    try {
        const { data: { user }, error } = await supabase.auth.getUser(token);
        if (error || !user) {
            return res.status(401).json({ error: 'Invalid or expired token' });
        }

        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

        let resolvedProfile = profile;
        if (!resolvedProfile && user.email) {
            const { data: byEmail } = await supabase
                .from('profiles')
                .select('*')
                .eq('email', user.email.trim().toLowerCase())
                .maybeSingle();
            resolvedProfile = byEmail;
        }

        if (profileError && !resolvedProfile) {
            return res.status(401).json({ error: 'User profile not found' });
        }

        if (!resolvedProfile) {
            return res.status(401).json({ error: 'User profile not found' });
        }

        const effectiveRole = await resolveAuthoritativeRole(
            user.email || resolvedProfile.email,
            resolvedProfile.role
        );

        req.user = {
            ...user,
            profile: {
                ...resolvedProfile,
                role: effectiveRole
            }
        };
        next();
    } catch (err) {
        console.error('Auth middleware error:', err);
        return res.status(500).json({ error: 'Authentication failed' });
    }
}

function adminOnly(req, res, next) {
    if (!req.user || !req.user.profile || req.user.profile.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access denied. Unauthorized account.' });
    }
    next();
}

function staffOrAdmin(req, res, next) {
    if (
        !req.user ||
        !req.user.profile ||
        (req.user.profile.role !== 'admin' && req.user.profile.role !== 'staff')
    ) {
        return res.status(403).json({ error: 'Staff or Admin access required.' });
    }
    next();
}

function studentOnly(req, res, next) {
    if (!req.user || !req.user.profile || req.user.profile.role !== 'student') {
        return res.status(403).json({ error: 'Student access required' });
    }
    next();
}

module.exports = {
    authMiddleware,
    adminOnly,
    staffOrAdmin,
    studentOnly,
    getAuthorizedAdminEmails,
    isAuthorizedAdminEmail,
    resolveAuthoritativeRole
};
