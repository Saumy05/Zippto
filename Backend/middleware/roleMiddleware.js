const { USER_ROLES } = require('../utils/constants');
const { effectivePermissions } = require('../utils/adminPermissions');

/**
 * Role-based authorization middleware
 */
const isUser = (req, res, next) => {
  if (req.userRole !== USER_ROLES.USER) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. User role required.'
    });
  }
  next();
};

const isVendor = (req, res, next) => {
  if (req.userRole !== USER_ROLES.VENDOR) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Vendor role required.'
    });
  }
  next();
};

const isAdmin = (req, res, next) => {
  if (req.userRole !== USER_ROLES.ADMIN && req.userRole !== 'super_admin' && req.userRole !== 'admin' && req.userRole !== 'ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin role required.'
    });
  }
  next();
};

const isAdminOrVendor = (req, res, next) => {
  if (req.userRole !== USER_ROLES.ADMIN && req.userRole !== 'super_admin' && req.userRole !== USER_ROLES.VENDOR) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin or Vendor role required.'
    });
  }
  next();
};

/**
 * Super Admin only middleware
 * Checks if admin user has super_admin role in database
 */
const isSuperAdmin = async (req, res, next) => {
  try {
    // The token role is always ADMIN; the real role (super_admin | admin) is on the admin record loaded by authenticate()
    const isAdminToken = ['ADMIN', 'admin', 'super_admin'].includes(req.userRole);
    if (!isAdminToken || req.user?.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Super admin role required.'
      });
    }
    next();
  } catch (error) {
    console.error('Super admin check error:', error);
    res.status(500).json({ success: false, message: 'Authorization check failed' });
  }
};

/**
 * Permission middleware. Super admins always pass; others need ONE of the keys.
 * Usage: requireAnyPermission('vendors.view', 'reports.view')
 */
const requireAnyPermission = (...keys) => (req, res, next) => {
  const admin = req.user;
  if (!admin) return res.status(401).json({ success: false, message: 'Authentication required.' });
  if (admin.role === 'super_admin') return next();
  const perms = effectivePermissions(admin);
  if (keys.some((k) => perms[k])) return next();
  return res.status(403).json({ success: false, message: `Access denied. You do not have "${keys[0]}" permission.` });
};
const requirePermission = (key) => requireAnyPermission(key);

module.exports = {
  requirePermission,
  requireAnyPermission,
  isUser,
  isVendor,
  isAdmin,
  isAdminOrVendor,
  isSuperAdmin
};

