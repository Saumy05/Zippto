const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authenticate } = require('../../middleware/authMiddleware');
const { isAdmin, requirePermission } = require('../../middleware/roleMiddleware');
const {
  getAllVendors,
  getVendorDetails,
  updateVendor,
  approveVendor,
  rejectVendor,
  suspendVendor,
  getVendorBookings,
  getVendorEarnings,
  getAllVendorBookings,
  getVendorPaymentsSummary,
  toggleVendorStatus,
  deleteVendor,
  adjustVendorWallet,
  getVendorWalletAdjustments
} = require('../../controllers/adminControllers/adminVendorController');

// Validation rules
const rejectVendorValidation = [
  body('reason').optional().trim()
];

// Routes
router.get('/vendors', authenticate, isAdmin, getAllVendors);
router.get('/vendors/bookings', authenticate, isAdmin, getAllVendorBookings);
router.get('/vendors/payments', authenticate, isAdmin, getVendorPaymentsSummary);
router.get('/vendors/:id', authenticate, isAdmin, getVendorDetails);
router.put('/vendors/:id', authenticate, isAdmin, updateVendor);
router.patch('/vendors/:id', authenticate, isAdmin, updateVendor);
router.post('/vendors/:id/approve', authenticate, isAdmin, approveVendor);
router.post('/vendors/:id/reject', authenticate, isAdmin, rejectVendorValidation, rejectVendor);
router.post('/vendors/:id/suspend', authenticate, isAdmin, suspendVendor);
router.patch('/vendors/:id/status', authenticate, isAdmin, toggleVendorStatus);
router.delete('/vendors/:id', authenticate, isAdmin, deleteVendor);
router.get('/vendors/:id/bookings', authenticate, isAdmin, getVendorBookings);
router.get('/vendors/:id/earnings', authenticate, isAdmin, getVendorEarnings);
router.get('/vendors/:id/wallet-adjustments', authenticate, isAdmin, getVendorWalletAdjustments);
router.post('/vendors/:id/wallet-adjustments', authenticate, isAdmin, requirePermission('vendors.wallet_adjust'), adjustVendorWallet);

module.exports = router;

