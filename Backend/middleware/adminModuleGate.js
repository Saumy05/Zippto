const { authenticate } = require('./authMiddleware');
const { isAdmin, requireAnyPermission } = require('./roleMiddleware');

/**
 * One table: which permission opens each admin module (view = GET/HEAD, manage = POST/PUT/PATCH/DELETE).
 * Mounted once in front of the admin routers (server.js) so a hidden menu item is not the only lock.
 * Super admin always passes. Paths here are relative to /api/admin.
 * `open` = routes left to their own checks (plans are read by every authenticated user).
 * `noCityAdmins` = modules whose controllers are not city-filtered: an admin assigned to a city is refused (fail closed),
 * so they can never see other cities' data. Only super admins and admins with no city can use them.
 * `overrides` = other keys for part of a module (first match wins).
 */
const MODULES = [
  { prefix: '/dashboard', view: 'dashboard.view', manage: 'dashboard.view' },
  { prefix: '/bookings', view: 'bookings.view', manage: 'bookings.manage' },
  { prefix: '/users', view: 'users.view', manage: 'users.manage',
    // the Users > Bookings screen is a bookings view
    overrides: [{ re: /^\/users\/bookings/, view: ['users.view', 'bookings.view'], manage: 'bookings.manage' }] },
  { prefix: '/vendors', view: 'vendors.view', manage: 'vendors.manage',
    // Vendor payments are finance data
    overrides: [
      // Money added to / taken from a vendor wallet: its own permission, never covered by vendors.manage
      { re: /^\/vendors\/[^/]+\/wallet-adjustments/, view: ['payments.view', 'vendors.wallet_adjust'], manage: 'vendors.wallet_adjust' },
      { re: /^\/vendors\/payments/, view: ['vendors.view', 'payments.view'], manage: 'payments.view' }
    ] },
  // The catalogue is also read by bookings / vendors screens
  { prefix: '/categories', view: ['catalog.view', 'bookings.view', 'vendors.view'], manage: 'catalog.manage' },
  { prefix: '/brands', view: ['catalog.view', 'bookings.view', 'vendors.view'], manage: 'catalog.manage' },
  { prefix: '/services', view: ['catalog.view', 'bookings.view', 'vendors.view'], manage: 'catalog.manage' },
  { prefix: '/vendor-services', view: ['catalog.view', 'vendors.view'], manage: 'catalog.manage' },
  { prefix: '/vendor-parts', view: ['catalog.view', 'vendors.view'], manage: 'catalog.manage' },
  { prefix: '/home-content', view: 'catalog.view', manage: 'catalog.manage' },
  { prefix: '/settlements', noCityAdmins: true, view: 'settlements.view', manage: 'settlements.manage' },
  { prefix: '/payments', noCityAdmins: true, view: 'payments.view', manage: 'payments.view' },
  { prefix: '/transactions', view: ['payments.view', 'users.view'], manage: 'payments.view' },
  { prefix: '/reports', noCityAdmins: true, view: 'reports.view', manage: 'reports.view' },
  { prefix: '/plans', view: 'plans.view', manage: 'plans.manage', open: [{ method: 'GET', re: /^\/plans(\/[^/]+)?$/ }] },
  { prefix: '/coupons', view: 'coupons.view', manage: 'coupons.manage' },
  { prefix: '/cms', view: 'cms.view', manage: 'cms.manage' },
  { prefix: '/tickets', view: 'tickets.view', manage: 'tickets.manage' },
  { prefix: '/reviews', noCityAdmins: true, view: 'reviews.view', manage: 'reviews.manage' }
  // /auth, /search, /upload, /settings (GET), /notifications keep their own checks; /admins, /roles, /cities, PUT /settings are super-admin only in their route files
];

const READ = new Set(['GET', 'HEAD']);
const norm = (p) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);

/** The permission key(s) a request needs, or null when no rule applies / the route is open. */
const requiredPermission = (method, rawPath) => {
  const path = norm(rawPath);
  const mod = MODULES.find((m) => path === m.prefix || path.startsWith(`${m.prefix}/`));
  if (!mod) return null;
  const m = String(method).toUpperCase();
  if ((mod.open || []).some((o) => o.method === m && o.re.test(path))) return null;
  const rule = (mod.overrides || []).find((o) => o.re.test(path)) || mod;
  return READ.has(m) ? rule.view : rule.manage;
};

/** True when the module is not city-filtered (see noCityAdmins above). */
const needsNoCity = (rawPath) => {
  const path = norm(rawPath);
  const mod = MODULES.find((m) => path === m.prefix || path.startsWith(`${m.prefix}/`));
  return !!mod?.noCityAdmins;
};

const adminModuleGate = (req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  const key = requiredPermission(req.method, req.path);
  if (!key) return next();
  const keys = Array.isArray(key) ? key : [key];
  return authenticate(req, res, () => isAdmin(req, res, () => requireAnyPermission(...keys)(req, res, () => {
    if (needsNoCity(req.path) && req.user?.role !== 'super_admin' && req.user?.cityId) {
      return res.status(403).json({ success: false, message: 'This section is not available to city-assigned admins.' });
    }
    next();
  })));
};

module.exports = { adminModuleGate, requiredPermission, needsNoCity, MODULES };
