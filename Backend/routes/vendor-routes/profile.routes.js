const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authenticate } = require('../../middleware/authMiddleware');
const { isVendor } = require('../../middleware/roleMiddleware');
const { getProfile, updateProfile, updateAddress, updateLocation, updateAvailability } = require('../../controllers/vendorControllers/vendorProfileController');

const { getAddresses, addAddress, updateAddressById, makePrimary, deleteAddress } = require('../../controllers/vendorControllers/vendorAddressController');

// Validation rules
const updateProfileValidation = [
  body('name').optional().trim().isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
  body('businessName').optional().trim().isLength({ max: 100 }).withMessage('Business name must be less than 100 characters')
];

const updateAddressValidation = [
  body('fullAddress').notEmpty().trim().withMessage('Full address is required'),
  body('lat').notEmpty().isFloat().withMessage('Valid latitude is required'),
  body('lng').notEmpty().isFloat().withMessage('Valid longitude is required')
];

// Routes
router.get('/profile', authenticate, isVendor, getProfile);
router.put('/profile', authenticate, isVendor, updateProfileValidation, updateProfile);
router.put('/address', authenticate, isVendor, updateAddressValidation, updateAddress);
router.get('/addresses', authenticate, isVendor, getAddresses);
router.post('/addresses', authenticate, isVendor, addAddress);
router.put('/addresses/:id', authenticate, isVendor, updateAddressById);
router.patch('/addresses/:id/primary', authenticate, isVendor, makePrimary);
router.delete('/addresses/:id', authenticate, isVendor, deleteAddress);
router.put('/profile/location', authenticate, isVendor, updateLocation);
router.patch('/availability', authenticate, isVendor, updateAvailability);

module.exports = router;


