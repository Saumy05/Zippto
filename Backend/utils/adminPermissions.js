/**
 * Admin permission keys (module.action). Super admins have everything.
 * view = read screens, manage = change data.
 * Admins saved before permissions existed (permissions === null) keep their old access: LEGACY_DEFAULT_KEYS.
 */
const PERMISSION_GROUPS = [
  { group: 'Dashboard', keys: [{ key: 'dashboard.view', label: 'View Dashboard' }] },
  { group: 'Bookings', keys: [{ key: 'bookings.view', label: 'View Bookings' }, { key: 'bookings.manage', label: 'Assign Vendor / Cancel Bookings' }] },
  { group: 'Users & Customers', keys: [{ key: 'users.view', label: 'View Users' }, { key: 'users.manage', label: 'Edit / Block / Delete Users' }] },
  { group: 'Vendors & Partners', keys: [{ key: 'vendors.view', label: 'View Vendors' }, { key: 'vendors.manage', label: 'Edit / Approve / Suspend Vendors' }] },
  { group: 'Service Catalog', keys: [{ key: 'catalog.view', label: 'View Categories, Brands, Services' }, { key: 'catalog.manage', label: 'Edit Catalog & Home Showcase' }] },
  { group: 'Settlements & Dues', keys: [{ key: 'settlements.view', label: 'View Settlements' }, { key: 'settlements.manage', label: 'Process Settlements, Withdrawals, Block Vendors' }] },
  { group: 'Payments & Ledger', keys: [{ key: 'payments.view', label: 'View Payments & Transactions' }, { key: 'vendors.wallet_adjust', label: 'Add Incentive / Bonus / Wallet Adjustment to Vendors' }] },
  { group: 'Reports', keys: [{ key: 'reports.view', label: 'View Reports & Analytics' }] },
  { group: 'Subscription Plans', keys: [{ key: 'plans.view', label: 'View Plans' }, { key: 'plans.manage', label: 'Create / Edit Plans' }] },
  { group: 'Coupons', keys: [{ key: 'coupons.view', label: 'View Coupons' }, { key: 'coupons.manage', label: 'Create / Edit Coupons' }] },
  { group: 'CMS & Blogs', keys: [{ key: 'cms.view', label: 'View CMS' }, { key: 'cms.manage', label: 'Edit CMS & Blogs' }] },
  { group: 'Support Tickets', keys: [{ key: 'tickets.view', label: 'View Tickets' }, { key: 'tickets.manage', label: 'Reply / Update Tickets' }] },
  { group: 'Ratings & Reviews', keys: [{ key: 'reviews.view', label: 'View Reviews' }, { key: 'reviews.manage', label: 'Moderate Reviews' }] }
];

const PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((g) => g.keys.map((k) => k.key));

// What a regular admin could do before permissions existed (the menu's non super-admin-only modules)
const LEGACY_DEFAULT_KEYS = [
  'dashboard.view', 'bookings.view', 'bookings.manage', 'users.view', 'users.manage',
  'vendors.view', 'vendors.manage', 'catalog.view', 'catalog.manage',
  'coupons.view', 'coupons.manage', 'cms.view', 'cms.manage', 'tickets.view', 'tickets.manage'
];

const toFlat = (keys) => {
  const flat = {};
  PERMISSION_KEYS.forEach((k) => { flat[k] = false; });
  (keys || []).forEach((k) => { if (k in flat) flat[k] = true; });
  return flat;
};

/** Flat { key: boolean } map for an admin. Super admin: all true. Legacy (null): old defaults. */
const effectivePermissions = (admin) => {
  if (!admin) return toFlat([]);
  if (admin.role === 'super_admin') return toFlat(PERMISSION_KEYS);
  if (admin.permissions === null || admin.permissions === undefined) return toFlat(LEGACY_DEFAULT_KEYS);
  return toFlat(PERMISSION_KEYS.filter((k) => admin.permissions[k] === true));
};

/** Keep only known keys that are true -> flat map; used when saving. */
const sanitizePermissions = (input) => {
  if (Array.isArray(input)) return toFlat(input);
  const keys = PERMISSION_KEYS.filter((k) => input && input[k] === true);
  return toFlat(keys);
};

module.exports = { PERMISSION_GROUPS, PERMISSION_KEYS, LEGACY_DEFAULT_KEYS, toFlat, effectivePermissions, sanitizePermissions };
