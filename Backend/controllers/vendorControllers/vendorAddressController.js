const Vendor = require('../../models/Vendor');

const MAX_ADDRESSES = 5;
const LABELS = ['Shop', 'Home', 'Office', 'Other'];

const clean = (v) => (typeof v === 'string' ? v.trim() : '');

/** Saved addresses; a vendor who only has the older single `address` sees it as one primary entry. */
const listFor = (vendor) => {
  if (vendor.addresses && vendor.addresses.length > 0) return vendor.addresses.map((a) => a.toObject());
  const a = vendor.address;
  if (a && (a.fullAddress || a.addressLine1 || a.city)) {
    return [{ _id: 'legacy', label: 'Shop', ...(a.toObject ? a.toObject() : a), isPrimary: true }];
  }
  return [];
};

/** Make `vendor.address` / `geoLocation` follow the primary entry so matching and city filtering keep working. */
const syncPrimary = (vendor) => {
  const primary = (vendor.addresses || []).find((a) => a.isPrimary) || vendor.addresses?.[0];
  if (!primary) return;
  vendor.addresses.forEach((a) => { a.isPrimary = a === primary; });
  vendor.address = {
    fullAddress: primary.fullAddress || '',
    addressLine1: primary.addressLine1 || '',
    addressLine2: primary.addressLine2 || '',
    city: primary.city || '',
    state: primary.state || '',
    pincode: primary.pincode || '',
    landmark: primary.landmark || '',
    lat: primary.lat,
    lng: primary.lng
  };
  if (primary.lat != null && primary.lng != null) {
    vendor.geoLocation = { type: 'Point', coordinates: [primary.lng, primary.lat] };
  }
};

/** Turn the existing single address into the first saved entry before the vendor adds or edits others. */
const seedFromLegacy = (vendor) => {
  if (vendor.addresses?.length > 0) return;
  const a = vendor.address;
  if (a && (a.fullAddress || a.addressLine1 || a.city)) {
    vendor.addresses.push({
      label: 'Shop',
      fullAddress: a.fullAddress, addressLine1: a.addressLine1, addressLine2: a.addressLine2,
      city: a.city, state: a.state, pincode: a.pincode, landmark: a.landmark, lat: a.lat, lng: a.lng,
      isPrimary: true
    });
  }
};

const readBody = (body) => {
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  return {
    label: LABELS.includes(body.label) ? body.label : 'Shop',
    fullAddress: clean(body.fullAddress),
    addressLine1: clean(body.addressLine1),
    addressLine2: clean(body.addressLine2),
    city: clean(body.city),
    state: clean(body.state),
    pincode: clean(body.pincode),
    landmark: clean(body.landmark),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null
  };
};

const invalid = (d) => {
  if (!d.fullAddress) return 'Please choose the address on the map or search for it.';
  if (d.lat == null || d.lng == null) return 'Please place the pin on the map.';
  return null;
};

const getAddresses = async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.user.id).select('address addresses');
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });
    res.status(200).json({ success: true, data: listFor(vendor), max: MAX_ADDRESSES });
  } catch (error) {
    console.error('Get vendor addresses error:', error);
    res.status(500).json({ success: false, message: 'Failed to load addresses' });
  }
};

const addAddress = async (req, res) => {
  try {
    const data = readBody(req.body);
    const problem = invalid(data);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    seedFromLegacy(vendor);
    if (vendor.addresses.length >= MAX_ADDRESSES) {
      return res.status(400).json({ success: false, message: `You can save up to ${MAX_ADDRESSES} addresses.` });
    }
    vendor.addresses.push({ ...data, isPrimary: vendor.addresses.length === 0 || !!req.body.isPrimary });
    syncPrimary(vendor);
    await vendor.save();
    res.status(201).json({ success: true, message: 'Address added', data: listFor(vendor) });
  } catch (error) {
    console.error('Add vendor address error:', error);
    res.status(500).json({ success: false, message: 'Failed to save address' });
  }
};

const updateAddressById = async (req, res) => {
  try {
    const data = readBody(req.body);
    const problem = invalid(data);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    seedFromLegacy(vendor);
    // a legacy entry has no stored id: it becomes the first saved address
    const entry = req.params.id === 'legacy' ? vendor.addresses[0] : vendor.addresses.id(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Address not found' });

    Object.assign(entry, data);
    if (req.body.isPrimary) entry.isPrimary = true;
    syncPrimary(vendor);
    await vendor.save();
    res.status(200).json({ success: true, message: 'Address updated', data: listFor(vendor) });
  } catch (error) {
    console.error('Update vendor address error:', error);
    res.status(500).json({ success: false, message: 'Failed to update address' });
  }
};

const makePrimary = async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });
    seedFromLegacy(vendor);
    const entry = req.params.id === 'legacy' ? vendor.addresses[0] : vendor.addresses.id(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Address not found' });
    entry.isPrimary = true;
    syncPrimary(vendor);
    await vendor.save();
    res.status(200).json({ success: true, message: 'Primary address changed', data: listFor(vendor) });
  } catch (error) {
    console.error('Make primary address error:', error);
    res.status(500).json({ success: false, message: 'Failed to change primary address' });
  }
};

const deleteAddress = async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });
    seedFromLegacy(vendor);
    const entry = req.params.id === 'legacy' ? vendor.addresses[0] : vendor.addresses.id(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Address not found' });
    if (vendor.addresses.length <= 1) {
      return res.status(400).json({ success: false, message: 'Keep at least one address: customers and bookings are matched using it.' });
    }
    const wasPrimary = entry.isPrimary;
    entry.deleteOne();
    if (wasPrimary && vendor.addresses.length > 0) vendor.addresses[0].isPrimary = true;
    syncPrimary(vendor);
    await vendor.save();
    res.status(200).json({ success: true, message: 'Address deleted', data: listFor(vendor) });
  } catch (error) {
    console.error('Delete vendor address error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete address' });
  }
};

module.exports = { getAddresses, addAddress, updateAddressById, makePrimary, deleteAddress };
