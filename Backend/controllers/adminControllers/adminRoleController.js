const mongoose = require('mongoose');
const Admin = require('../../models/Admin');
const AdminRole = require('../../models/AdminRole');
const { PERMISSION_GROUPS, PERMISSION_KEYS, sanitizePermissions } = require('../../utils/adminPermissions');

/** Admin roles: saved permission sets (super admin only). Assigning copies keys onto the admin; editing can push to members. */

const STARTER_ROLES = [
  { name: 'Support Agent', description: 'Answers tickets and looks into bookings.',
    permissionKeys: ['dashboard.view', 'users.view', 'vendors.view', 'bookings.view', 'tickets.view', 'tickets.manage', 'reviews.view'] },
  { name: 'Operations Manager', description: 'Runs bookings, vendors and the catalogue.',
    permissionKeys: ['dashboard.view', 'bookings.view', 'bookings.manage', 'users.view', 'vendors.view', 'vendors.manage', 'catalog.view', 'catalog.manage', 'tickets.view', 'tickets.manage'] },
  { name: 'Finance', description: 'Settlements, payments and reports.',
    permissionKeys: ['dashboard.view', 'settlements.view', 'settlements.manage', 'payments.view', 'reports.view'] },
  { name: 'Content Manager', description: 'Catalogue, coupons and website content.',
    permissionKeys: ['dashboard.view', 'catalog.view', 'catalog.manage', 'coupons.view', 'coupons.manage', 'cms.view', 'cms.manage'] }
];

const cleanKeys = (keys) => [...new Set((Array.isArray(keys) ? keys : []).filter((k) => PERMISSION_KEYS.includes(k)))];
const sameSet = (perms, keys) => {
  const have = PERMISSION_KEYS.filter((k) => perms?.[k] === true);
  return have.length === keys.length && have.every((k) => keys.includes(k));
};
const respondError = (res, error, fallback) => {
  if (error?.code === 11000) return res.status(409).json({ success: false, message: 'A role with this name already exists.' });
  if (error?.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
  console.error(fallback, error);
  return res.status(500).json({ success: false, message: fallback });
};
const notFound = (res) => res.status(404).json({ success: false, message: 'Role not found' });

const applyRoleToMembers = async (role) => {
  const members = await Admin.find({ roleId: role._id, role: { $ne: 'super_admin' } });
  let changed = 0;
  for (const m of members) {
    if (sameSet(m.permissions, role.permissionKeys)) continue;
    m.permissions = sanitizePermissions(role.permissionKeys);
    m.markModified('permissions');
    await m.save();
    changed += 1;
  }
  return { members: members.length, changed };
};

// GET /api/admin/roles  (+ the permission catalogue the form needs)
const listRoles = async (req, res) => {
  try {
    const [roles, counts] = await Promise.all([
      AdminRole.find().sort({ name: 1 }).lean(),
      Admin.aggregate([{ $match: { roleId: { $ne: null } } }, { $group: { _id: '$roleId', n: { $sum: 1 } } }])
    ]);
    const byId = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
    res.json({ success: true, data: roles.map((r) => ({ ...r, memberCount: byId[String(r._id)] || 0 })), groups: PERMISSION_GROUPS });
  } catch (error) { respondError(res, error, 'Failed to load roles'); }
};

const getRole = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const role = await AdminRole.findById(req.params.id).lean();
    if (!role) return notFound(res);
    const members = await Admin.find({ roleId: role._id }).select('name email role isActive permissions').lean();
    res.json({ success: true, data: { ...role, members: members.map((m) => ({
      _id: m._id, name: m.name, email: m.email, isActive: m.isActive,
      customised: m.role !== 'super_admin' && !sameSet(m.permissions, role.permissionKeys)
    })) } });
  } catch (error) { respondError(res, error, 'Failed to load role'); }
};

const createRole = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'Role name is required' });
    const role = await AdminRole.create({
      name, description: req.body.description, permissionKeys: cleanKeys(req.body.permissionKeys),
      createdBy: req.user._id, updatedBy: req.user._id
    });
    res.status(201).json({ success: true, data: role });
  } catch (error) { respondError(res, error, 'Failed to create role'); }
};

// body: { name, description, permissionKeys, applyToMembers }
const updateRole = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const role = await AdminRole.findById(req.params.id);
    if (!role) return notFound(res);
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) return res.status(400).json({ success: false, message: 'Role name is required' });
      role.name = name;
    }
    if (req.body.description !== undefined) role.description = req.body.description;
    if (req.body.permissionKeys !== undefined) role.permissionKeys = cleanKeys(req.body.permissionKeys);
    role.updatedBy = req.user._id;
    await role.save();
    const applied = req.body.applyToMembers === true ? await applyRoleToMembers(role) : null;
    res.json({ success: true, data: role, applied });
  } catch (error) { respondError(res, error, 'Failed to update role'); }
};

// Blocked while anyone still has the role
const deleteRole = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const role = await AdminRole.findById(req.params.id);
    if (!role) return notFound(res);
    const members = await Admin.countDocuments({ roleId: role._id });
    if (members > 0) return res.status(409).json({ success: false, message: `${members} admin(s) still have this role. Move them to another role first.` });
    await role.deleteOne();
    res.json({ success: true, message: 'Role deleted' });
  } catch (error) { respondError(res, error, 'Failed to delete role'); }
};

// Idempotent: adds only the missing starter roles
const seedStarterRoles = async (req, res) => {
  try {
    const created = [];
    for (const r of STARTER_ROLES) {
      const exists = await AdminRole.findOne({ name: r.name }).collation({ locale: 'en', strength: 2 }).lean();
      if (!exists) created.push(await AdminRole.create({ ...r, createdBy: req.user._id, updatedBy: req.user._id }));
    }
    res.status(201).json({ success: true, message: created.length ? `${created.length} starter role(s) added` : 'Starter roles already exist', data: created });
  } catch (error) { respondError(res, error, 'Failed to add starter roles'); }
};

module.exports = { listRoles, getRole, createRole, updateRole, deleteRole, seedStarterRoles };
