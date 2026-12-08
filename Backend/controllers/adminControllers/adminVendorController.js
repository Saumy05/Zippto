const Vendor = require('../../models/Vendor');
const Booking = require('../../models/Booking');
const Transaction = require('../../models/Transaction');
const VendorBill = require('../../models/VendorBill');
const { validationResult } = require('express-validator');
const { VENDOR_STATUS, BOOKING_STATUS, PAYMENT_STATUS } = require('../../utils/constants');
const { createNotification } = require('../notificationControllers/notificationController');
const { sendSMS } = require('../../services/smsService');
const { sendVendorApprovedEmail } = require('../../services/emailService');
const { getCityScope, vendorScope, bookingScope, vendorInScope, notFound } = require('../../utils/cityScope');

/**
 * Get all vendors with filters and pagination
 */
const getAllVendors = async (req, res) => {
  try {
    const {
      search,
      approvalStatus,
      isActive,
      page = 1,
      limit = 20
    } = req.query;

    // Build query (city-scoped admins only see vendors from their city)
    const scope = await getCityScope(req);
    const query = { ...vendorScope(scope) };

    if (approvalStatus) {
      query.approvalStatus = approvalStatus;
    }
    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }

    // Search by name, email, phone, or business name
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { businessName: { $regex: search, $options: 'i' } }
      ];
    }

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Get vendors
    const vendors = await Vendor.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    // Get total count
    const total = await Vendor.countDocuments(query);

    res.status(200).json({
      success: true,
      data: vendors,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Get all vendors error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vendors. Please try again.'
    });
  }
};

/**
 * Get vendor details
 */
const getVendorDetails = async (req, res) => {
  try {
    const { id } = req.params;

    const vendor = await Vendor.findById(id).select('-password');
    const scope = await getCityScope(req);

    if (!vendor || !vendorInScope(scope, vendor)) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    // Get vendor stats from VendorBill (single source of truth)
    const totalBookings = await Booking.countDocuments({ vendorId: vendor._id });
    const completedBookings = await Booking.countDocuments({ vendorId: vendor._id, status: BOOKING_STATUS.COMPLETED });

    const earningsResult = await VendorBill.aggregate([
      {
        $match: {
          vendorId: vendor._id,
          status: 'paid'
        }
      },
      {
        $group: {
          _id: null,
          totalEarnings: { $sum: '$vendorTotalEarning' },
          totalRevenue: { $sum: '$grandTotal' }
        }
      }
    ]);

    const bookingStats = [{
      totalBookings,
      completedBookings,
      totalEarnings: earningsResult[0]?.totalEarnings || 0,
      totalRevenue: earningsResult[0]?.totalRevenue || 0
    }];

    res.status(200).json({
      success: true,
      data: {
        vendor,
        stats: bookingStats[0] || {
          totalBookings: 0,
          completedBookings: 0,
          totalEarnings: 0
        }
      }
    });
  } catch (error) {
    console.error('Get vendor details error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vendor details. Please try again.'
    });
  }
};

/**
 * Approve vendor registration
 */
const approveVendor = async (req, res) => {
  try {
    const { id } = req.params;

    const vendor = await Vendor.findById(id);
    const scope = await getCityScope(req);

    if (!vendor || !vendorInScope(scope, vendor)) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    vendor.approvalStatus = VENDOR_STATUS.APPROVED;
    vendor.approvalDate = new Date();
    await vendor.save();

    // Send notification to vendor. A pending vendor cannot log in, so they usually have no FCM
    // token yet - also tell them by SMS and email so they know they can now log in.
    const approvalMessage = 'Your vendor registration has been approved. You can now start accepting bookings.';
    await createNotification({
      vendorId: vendor._id,
      type: 'vendor_approved',
      title: 'Vendor Registration Approved',
      message: approvalMessage,
      relatedId: vendor._id,
      relatedType: 'vendor',
      pushData: { type: 'vendor_approved', link: '/vendor/dashboard' }
    });

    // Best-effort side channels: a failure here must never block the approval itself
    await Promise.allSettled([
      sendSMS(vendor.phone, 'Your Zippto Partner account is approved. Log in to the Zippto Partner app to start accepting bookings.'),
      sendVendorApprovedEmail(vendor.email, vendor.name)
    ]);

    // Emit live status update to vendor room
    try {
      const { getIO } = require('../../sockets');
      const io = getIO();
      if (io) {
        io.to(`vendor_${vendor._id.toString()}`).emit('vendor_status_updated', {
          vendorId: vendor._id,
          approvalStatus: VENDOR_STATUS.APPROVED,
          message: approvalMessage
        });
      }
    } catch (sockErr) {
      console.warn('Socket emit vendor_status_updated warning:', sockErr.message);
    }

    res.status(200).json({
      success: true,
      message: 'Vendor approved successfully',
      data: vendor
    });
  } catch (error) {
    console.error('Approve vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to approve vendor. Please try again.'
    });
  }
};

/**
 * Reject vendor registration
 */
const rejectVendor = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { id } = req.params;
    const { reason } = req.body;

    const vendor = await Vendor.findById(id);
    const scope = await getCityScope(req);

    if (!vendor || !vendorInScope(scope, vendor)) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    vendor.approvalStatus = VENDOR_STATUS.REJECTED;
    vendor.rejectedReason = reason || 'Registration rejected by admin';
    await vendor.save();

    // Send notification to vendor
    await createNotification({
      vendorId: vendor._id,
      type: 'vendor_rejected',
      title: 'Vendor Registration Rejected',
      message: `Your vendor registration has been rejected. Reason: ${vendor.rejectedReason}`,
      relatedId: vendor._id,
      relatedType: 'vendor'
    });

    // Emit live status update to vendor room
    try {
      const { getIO } = require('../../sockets');
      const io = getIO();
      if (io) {
        io.to(`vendor_${vendor._id.toString()}`).emit('vendor_status_updated', {
          vendorId: vendor._id,
          approvalStatus: VENDOR_STATUS.REJECTED,
          rejectedReason: vendor.rejectedReason,
          message: `Your vendor registration has been rejected. Reason: ${vendor.rejectedReason}`
        });
      }
    } catch (sockErr) {
      console.warn('Socket emit vendor_status_updated warning:', sockErr.message);
    }

    res.status(200).json({
      success: true,
      message: 'Vendor rejected successfully',
      data: vendor
    });
  } catch (error) {
    console.error('Reject vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reject vendor. Please try again.'
    });
  }
};

/**
 * Suspend vendor
 */
const suspendVendor = async (req, res) => {
  try {
    const { id } = req.params;

    const vendor = await Vendor.findById(id);
    const scope = await getCityScope(req);

    if (!vendor || !vendorInScope(scope, vendor)) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    vendor.approvalStatus = VENDOR_STATUS.SUSPENDED;
    vendor.isActive = false;
    await vendor.save();

    res.status(200).json({
      success: true,
      message: 'Vendor suspended successfully',
      data: vendor
    });
  } catch (error) {
    console.error('Suspend vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to suspend vendor. Please try again.'
    });
  }
};

/**
 * View vendor bookings
 */
const getVendorBookings = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, page = 1, limit = 20 } = req.query;

    const scope = await getCityScope(req);
    if (scope) {
      const owner = await Vendor.findById(id).select('address');
      if (!owner || !vendorInScope(scope, owner)) return notFound(res, 'Vendor');
    }

    // Build query
    const query = { vendorId: id };
    if (status) {
      query.status = status;
    }

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Get bookings
    const bookings = await Booking.find(query)
      .populate('userId', 'name phone')
      .populate('serviceId', 'title iconUrl')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Booking.countDocuments(query);

    res.status(200).json({
      success: true,
      data: bookings,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Get vendor bookings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vendor bookings. Please try again.'
    });
  }
};

/**
 * View vendor earnings
 */
const getVendorEarnings = async (req, res) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.query;

    const scope = await getCityScope(req);
    if (scope) {
      const owner = await Vendor.findById(id).select('address');
      if (!owner || !vendorInScope(scope, owner)) return notFound(res, 'Vendor');
    }

    // Get earnings from VendorBill (single source of truth)
    const billQuery = {
      vendorId: require('mongoose').Types.ObjectId(id),
      status: 'paid'
    };

    if (startDate || endDate) {
      billQuery.paidAt = {};
      if (startDate) billQuery.paidAt.$gte = new Date(startDate);
      if (endDate) billQuery.paidAt.$lte = new Date(endDate);
    }

    const earnings = await VendorBill.aggregate([
      { $match: billQuery },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$grandTotal' },
          vendorEarnings: { $sum: '$vendorTotalEarning' },
          platformCommission: { $sum: '$companyRevenue' },
          totalBookings: { $sum: 1 }
        }
      }
    ]);

    res.status(200).json({
      success: true,
      data: earnings[0] || {
        totalRevenue: 0,
        vendorEarnings: 0,
        platformCommission: 0,
        totalBookings: 0
      }
    });
  } catch (error) {
    console.error('Get vendor earnings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vendor earnings. Please try again.'
    });
  }
};

/**
 * Get all vendor bookings (global)
 */
const getAllVendorBookings = async (req, res) => {
  try {
    const { status, page = 1, limit = 20, search } = req.query;

    const scope = await getCityScope(req);
    const query = { vendorId: { $exists: true, $ne: null }, ...bookingScope(scope) };
    if (status) {
      query.status = status;
    }

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // If search is provided, we need to find vendors by business name or name first
    if (search) {
      const vendors = await Vendor.find({
        $or: [
          { businessName: { $regex: search, $options: 'i' } },
          { name: { $regex: search, $options: 'i' } },
          { phone: { $regex: search, $options: 'i' } }
        ]
      }).select('_id');

      const vendorIds = vendors.map(v => v._id);
      query.vendorId = { $in: vendorIds };
    }

    const bookings = await Booking.find(query)
      .populate('vendorId', 'name businessName phone profileImage')
      .populate('userId', 'name phone')
      .populate('serviceId', 'title iconUrl')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Booking.countDocuments(query);

    res.status(200).json({
      success: true,
      data: bookings,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Get all vendor bookings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch all vendor bookings.'
    });
  }
};

/**
 * Get vendor payments summary
 */
const getVendorPaymentsSummary = async (req, res) => {
  try {
    // Return vendors with their wallet balances and earnings
    const scope = await getCityScope(req);
    const vendors = await Vendor.find({
      'wallet.balance': { $exists: true },
      ...vendorScope(scope)
    })
      .select('name businessName phone wallet email approvalStatus')
      .sort({ 'wallet.balance': -1 });

    res.status(200).json({
      success: true,
      data: vendors
    });
  } catch (error) {
    console.error('Get vendor payments summary error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vendor payments summary.'
    });
  }
};

/**
 * Toggle vendor active status (approve/disable login)
 */
const toggleVendorStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body; // Expecting { isActive: true/false }

    const vendor = await Vendor.findById(id);
    const scope = await getCityScope(req);

    if (!vendor || !vendorInScope(scope, vendor)) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    vendor.isActive = isActive;
    await vendor.save();

    // Log the action (optional but recommended)
    // console.log(`Vendor ${vendor._id} status changed to ${isActive}`);

    res.status(200).json({
      success: true,
      message: `Vendor ${isActive ? 'activated' : 'deactivated'} successfully`,
      data: vendor
    });
  } catch (error) {
    console.error('Toggle vendor status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update vendor status'
    });
  }
};

/**
 * Delete vendor
 */
const deleteVendor = async (req, res) => {
  try {
    const { id } = req.params;

    const scope = await getCityScope(req);
    if (scope) {
      const existing = await Vendor.findById(id).select('address');
      if (!existing || !vendorInScope(scope, existing)) return notFound(res, 'Vendor');
    }

    const vendor = await Vendor.findByIdAndDelete(id);

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Vendor deleted successfully'
    });
  } catch (error) {
    console.error('Delete vendor error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete vendor'
    });
  }
};

/**
 * Update vendor details (Admin)
 */
const updateVendor = async (req, res) => {
  try {
    const { id } = req.params;
    const vendor = await Vendor.findById(id);
    const scope = await getCityScope(req);

    if (!vendor || !vendorInScope(scope, vendor)) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found'
      });
    }

    const {
      name,
      email,
      phone,
      password,
      businessName,
      service,
      categories,
      skills,
      approvalStatus,
      isActive,
      isPhoneVerified,
      isEmailVerified,
      profilePhoto,
      address,
      aadhar,
      pan,
      otherDocuments,
      wallet,
      bankDetails,
      settings
    } = req.body;

    // Check email conflict
    if (email && email.trim()) {
      if (email.toLowerCase().trim() !== (vendor.email || '').toLowerCase()) {
        const existingEmail = await Vendor.findOne({
          _id: { $ne: id },
          email: email.toLowerCase().trim()
        });
        if (existingEmail) {
          return res.status(400).json({
            success: false,
            message: 'Another vendor already exists with this email address'
          });
        }
        vendor.email = email.toLowerCase().trim();
      }
    } else if (email === '' || email === null) {
      vendor.email = undefined;
    }

    // Check phone conflict
    if (phone && phone !== vendor.phone) {
      const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
      const existingPhone = await Vendor.findOne({
        _id: { $ne: id },
        $or: [{ phone }, { phone: cleanPhone }]
      });
      if (existingPhone) {
        return res.status(400).json({
          success: false,
          message: 'Another vendor already exists with this phone number'
        });
      }
      vendor.phone = cleanPhone || phone.trim();
    }

    if (name !== undefined) vendor.name = name.trim();
    if (businessName !== undefined) vendor.businessName = businessName ? businessName.trim() : '';
    if (password && password.trim().length >= 6) {
      vendor.password = password.trim(); // Will be hashed via pre-save hook
    }
    if (service !== undefined) {
      const parsedService = Array.isArray(service)
        ? service
        : (typeof service === 'string' ? service.split(',').map(s => s.trim()).filter(Boolean) : []);
      vendor.service = parsedService;
      vendor.categories = parsedService;
    }
    if (categories !== undefined && Array.isArray(categories)) {
      vendor.categories = categories;
      if (!service) vendor.service = categories;
    }
    if (skills !== undefined) {
      vendor.skills = Array.isArray(skills) ? skills : [];
    }
    if (approvalStatus !== undefined && Object.values(VENDOR_STATUS).includes(approvalStatus)) {
      vendor.approvalStatus = approvalStatus;
      if (approvalStatus === VENDOR_STATUS.APPROVED && !vendor.approvalDate) {
        vendor.approvalDate = new Date();
      }
    }
    if (isActive !== undefined) vendor.isActive = Boolean(isActive);
    if (isPhoneVerified !== undefined) vendor.isPhoneVerified = Boolean(isPhoneVerified);
    if (isEmailVerified !== undefined) vendor.isEmailVerified = Boolean(isEmailVerified);
    if (profilePhoto !== undefined) vendor.profilePhoto = profilePhoto || null;

    // Address
    if (address && typeof address === 'object') {
      const currentAddr = vendor.address || {};
      vendor.address = {
        fullAddress: address.fullAddress || `${address.addressLine1 || ''} ${address.addressLine2 || ''} ${address.city || ''} ${address.state || ''} ${address.pincode || ''}`.trim(),
        addressLine1: address.addressLine1 !== undefined ? address.addressLine1 : currentAddr.addressLine1,
        addressLine2: address.addressLine2 !== undefined ? address.addressLine2 : currentAddr.addressLine2,
        city: address.city !== undefined ? address.city : currentAddr.city,
        state: address.state !== undefined ? address.state : currentAddr.state,
        pincode: address.pincode !== undefined ? address.pincode : currentAddr.pincode,
        landmark: address.landmark !== undefined ? address.landmark : currentAddr.landmark,
        lat: address.lat !== undefined ? Number(address.lat) : currentAddr.lat,
        lng: address.lng !== undefined ? Number(address.lng) : currentAddr.lng
      };
      if (address.lng && address.lat) {
        vendor.geoLocation = {
          type: 'Point',
          coordinates: [Number(address.lng), Number(address.lat)]
        };
      }
    }

    // Aadhar
    if (aadhar && typeof aadhar === 'object') {
      vendor.aadhar = {
        number: aadhar.number !== undefined ? aadhar.number.trim() : (vendor.aadhar?.number || ''),
        document: aadhar.document !== undefined ? aadhar.document : (vendor.aadhar?.document || ''),
        backDocument: aadhar.backDocument !== undefined ? aadhar.backDocument : (vendor.aadhar?.backDocument || '')
      };
    }

    // PAN
    if (pan && typeof pan === 'object') {
      vendor.pan = {
        number: pan.number !== undefined ? pan.number.trim().toUpperCase() : (vendor.pan?.number || ''),
        document: pan.document !== undefined ? pan.document : (vendor.pan?.document || '')
      };
    }

    // Other Docs
    if (otherDocuments !== undefined && Array.isArray(otherDocuments)) {
      vendor.otherDocuments = otherDocuments;
    }

    // Wallet settings & limits
    if (wallet && typeof wallet === 'object') {
      if (wallet.cashLimit !== undefined) vendor.wallet.cashLimit = Number(wallet.cashLimit);
      if (wallet.isBlocked !== undefined) {
        vendor.wallet.isBlocked = Boolean(wallet.isBlocked);
        if (wallet.isBlocked) {
          vendor.wallet.blockedAt = new Date();
          vendor.wallet.blockReason = wallet.blockReason || 'Blocked by administrator';
        } else {
          vendor.wallet.blockedAt = null;
          vendor.wallet.blockReason = null;
        }
      }
      if (wallet.blockReason !== undefined && vendor.wallet.isBlocked) {
        vendor.wallet.blockReason = wallet.blockReason;
      }
    }

    // Bank Details
    if (bankDetails && typeof bankDetails === 'object') {
      vendor.bankDetails = {
        accountHolderName: bankDetails.accountHolderName !== undefined ? bankDetails.accountHolderName : (vendor.bankDetails?.accountHolderName || ''),
        bankName: bankDetails.bankName !== undefined ? bankDetails.bankName : (vendor.bankDetails?.bankName || ''),
        accountNumber: bankDetails.accountNumber !== undefined ? bankDetails.accountNumber : (vendor.bankDetails?.accountNumber || ''),
        ifscCode: bankDetails.ifscCode !== undefined ? bankDetails.ifscCode : (vendor.bankDetails?.ifscCode || ''),
        upiId: bankDetails.upiId !== undefined ? bankDetails.upiId : (vendor.bankDetails?.upiId || ''),
        isVerified: bankDetails.isVerified !== undefined ? Boolean(bankDetails.isVerified) : (vendor.bankDetails?.isVerified || false)
      };
    }

    // Settings
    if (settings && typeof settings === 'object') {
      vendor.settings = {
        notifications: settings.notifications !== undefined ? Boolean(settings.notifications) : (vendor.settings?.notifications ?? true),
        soundAlerts: settings.soundAlerts !== undefined ? Boolean(settings.soundAlerts) : (vendor.settings?.soundAlerts ?? true),
        language: settings.language || vendor.settings?.language || 'en',
        serviceRange: Number(settings.serviceRange) || vendor.settings?.serviceRange || 10
      };
    }

    await vendor.save();

    res.status(200).json({
      success: true,
      message: 'Vendor details updated successfully',
      data: vendor
    });
  } catch (error) {
    console.error('Update vendor error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update vendor details'
    });
  }
};

// ---------------------------------------------------------------------------
// Wallet adjustments (incentive / bonus / manual credit or debit)
// ---------------------------------------------------------------------------
const ADJUSTMENT_KINDS = {
  incentive: { credit: true, label: 'Incentive' },
  bonus: { credit: true, label: 'Bonus' },
  adjustment_credit: { credit: true, label: 'Wallet credit' },
  adjustment_debit: { credit: false, label: 'Wallet debit' },
  penalty: { credit: false, label: 'Penalty' }
};
const MAX_ADJUSTMENT_AMOUNT = 50000;

/**
 * Add an incentive / bonus / credit to a vendor's withdrawable earnings, or take a debit / penalty from it.
 * A debit first uses up earnings; whatever earnings cannot cover is added to the vendor's dues instead.
 * Every call writes one immutable Transaction row (who, why, balance before/after). Mistakes are fixed by a reversing entry.
 */
const adjustVendorWallet = async (req, res) => {
  try {
    const { kind, amount, reason, bookingId, idempotencyKey } = req.body || {};
    const cfg = ADJUSTMENT_KINDS[kind];
    if (!cfg) return res.status(400).json({ success: false, message: 'Invalid adjustment type.' });

    const value = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be greater than 0.' });
    }
    if (value > MAX_ADJUSTMENT_AMOUNT) {
      return res.status(400).json({ success: false, message: `A single adjustment cannot exceed ₹${MAX_ADJUSTMENT_AMOUNT.toLocaleString('en-IN')}.` });
    }
    const note = String(reason || '').trim();
    if (note.length < 5) {
      return res.status(400).json({ success: false, message: 'A reason of at least 5 characters is required.' });
    }
    if (bookingId && !mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking reference.' });
    }
    const key = idempotencyKey ? String(idempotencyKey).slice(0, 100) : null;
    if (key) {
      const existing = await Transaction.findOne({ 'metadata.idempotencyKey': key });
      if (existing) return res.status(200).json({ success: true, duplicate: true, data: existing });
    }

    const scope = await getCityScope(req);
    const vendor = await Vendor.findById(req.params.id).select('name businessName address wallet');
    if (!vendor || !vendorInScope(scope, vendor)) return notFound(res, 'Vendor');

    // One atomic update, so a booking payout landing at the same moment cannot be overwritten
    const update = cfg.credit
      ? { $inc: { 'wallet.earnings': value } }
      : [{
          $set: {
            'wallet.dues': { $add: [{ $ifNull: ['$wallet.dues', 0] }, { $max: [0, { $subtract: [value, { $ifNull: ['$wallet.earnings', 0] }] }] }] },
            'wallet.earnings': { $max: [0, { $subtract: [{ $ifNull: ['$wallet.earnings', 0] }, value] }] }
          }
        }];
    const before = await Vendor.findOneAndUpdate({ _id: vendor._id }, update, { new: false }).select('wallet.earnings wallet.dues');
    const earningsBefore = before.wallet?.earnings || 0;
    const duesBefore = before.wallet?.dues || 0;
    const fromEarnings = cfg.credit ? value : Math.min(value, earningsBefore);
    const toDues = cfg.credit ? 0 : Math.round((value - fromEarnings) * 100) / 100;
    const earningsAfter = cfg.credit ? earningsBefore + value : earningsBefore - fromEarnings;
    const duesAfter = duesBefore + toDues;

    const admin = req.user;
    let txn;
    try {
      txn = await Transaction.create({
        vendorId: vendor._id,
        bookingId: bookingId || null,
        type: kind,
        amount: value,
        status: 'completed',
        paymentMethod: 'system',
        description: `${cfg.label}: ${note}`,
        balanceBefore: earningsBefore,
        balanceAfter: earningsAfter,
        metadata: {
          direction: cfg.credit ? 'credit' : 'debit',
          reason: note,
          adminId: admin._id,
          adminName: admin.name,
          fromEarnings,
          addedToDues: toDues,
          duesBefore,
          duesAfter,
          idempotencyKey: key
        }
      });
    } catch (err) {
      // Ledger row failed after the wallet moved: put the wallet back so money and ledger never disagree
      await Vendor.updateOne({ _id: vendor._id }, { $set: { 'wallet.earnings': earningsBefore, 'wallet.dues': duesBefore } });
      if (err.code === 11000) return res.status(200).json({ success: true, duplicate: true });
      throw err;
    }

    createNotification({
      vendorId: vendor._id,
      type: cfg.credit ? 'wallet_credit' : 'wallet_debit',
      title: cfg.credit ? `${cfg.label} added: ₹${value}` : `${cfg.label} applied: ₹${value}`,
      message: note,
      relatedId: txn._id,
      relatedType: 'transaction',
      pushData: { type: cfg.credit ? 'wallet_credit' : 'wallet_debit', link: '/vendor/wallet' }
    }).catch((e) => console.error('Wallet adjustment notification failed:', e.message));

    res.status(201).json({
      success: true,
      message: `${cfg.label} of ₹${value} recorded.`,
      data: { transaction: txn, wallet: { earnings: earningsAfter, dues: duesAfter } }
    });
  } catch (error) {
    console.error('Adjust vendor wallet error:', error);
    res.status(500).json({ success: false, message: 'Failed to adjust vendor wallet.' });
  }
};

/** History of admin wallet adjustments for one vendor, newest first. */
const getVendorWalletAdjustments = async (req, res) => {
  try {
    const scope = await getCityScope(req);
    const vendor = await Vendor.findById(req.params.id).select('name businessName address wallet');
    if (!vendor || !vendorInScope(scope, vendor)) return notFound(res, 'Vendor');

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = { vendorId: vendor._id, type: { $in: Object.keys(ADJUSTMENT_KINDS) } };
    const [items, total] = await Promise.all([
      Transaction.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Transaction.countDocuments(filter)
    ]);
    res.status(200).json({
      success: true,
      data: items,
      wallet: { earnings: vendor.wallet?.earnings || 0, dues: vendor.wallet?.dues || 0 },
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    console.error('Get wallet adjustments error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch wallet adjustments.' });
  }
};

module.exports = {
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
};

