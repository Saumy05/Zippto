const mongoose = require('mongoose');
const { PERMISSION_KEYS } = require('../utils/adminPermissions');

/**
 * AdminRole: a named, reusable set of permissions ("Support Agent", "Finance").
 * A template: assigning it copies the keys onto the admin (Admin.permissions is what the system reads).
 */
const adminRoleSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, trim: true, maxlength: 300, default: '' },
  permissionKeys: {
    type: [String],
    default: [],
    validate: { validator: (keys) => keys.every((k) => PERMISSION_KEYS.includes(k)), message: 'Unknown permission key' }
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null }
}, { timestamps: true });

adminRoleSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('AdminRole', adminRoleSchema);
