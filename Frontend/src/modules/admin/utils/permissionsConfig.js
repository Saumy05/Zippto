import { getAdminProfile } from '../services/settingsService';

/**
 * Permission keys grouped by module. Mirrors Backend/utils/adminPermissions.js
 * (the server enforces the same keys on every request; the menu and page guards here only hide what you can't use).
 */
export const PERMISSION_GROUPS = [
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

export const getAllPermissionKeys = () => PERMISSION_GROUPS.flatMap((g) => g.keys.map((k) => k.key));

export const buildDefaultPermissions = () => {
  const p = {};
  getAllPermissionKeys().forEach((k) => { p[k] = false; });
  return p;
};

export const countEnabledPermissions = (permissions = {}) => Object.values(permissions).filter(Boolean).length;

// Same defaults the server gives admins created before permissions existed
const LEGACY_KEYS = [
  'dashboard.view', 'bookings.view', 'bookings.manage', 'users.view', 'users.manage', 'vendors.view', 'vendors.manage',
  'catalog.view', 'catalog.manage', 'coupons.view', 'coupons.manage', 'cms.view', 'cms.manage', 'tickets.view', 'tickets.manage'
];

const STORAGE_KEY = 'adminData';

export const getStoredAdmin = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY) || '{}');
  } catch (e) {
    return {};
  }
};

/** True when the admin may use any of `keys`. Super admin always can. A stored login without permissions yet counts as legacy. */
export const hasAnyPermission = (admin, keys = []) => {
  if (!keys.length) return true;
  if (admin?.role === 'super_admin') return true;
  const perms = admin?.permissions;
  if (!perms) return keys.some((k) => LEGACY_KEYS.includes(k));
  return keys.some((k) => perms[k] === true);
};

/** Re-read this admin's permissions from the server so changes made by the super admin apply without logging in again. */
export const refreshAdminPermissions = async () => {
  try {
    const res = await getAdminProfile();
    const fresh = res?.data;
    if (!fresh) return null;
    const store = sessionStorage.getItem(STORAGE_KEY) ? sessionStorage : localStorage;
    const merged = { ...getStoredAdmin(), role: fresh.role, permissions: fresh.permissions, cityId: fresh.cityId?._id || fresh.cityId || null };
    store.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch (e) {
    return null;
  }
};
