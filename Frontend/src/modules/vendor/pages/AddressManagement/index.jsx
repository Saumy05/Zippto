import React, { useState, useEffect, useRef } from 'react';
import { FiMapPin, FiSave, FiSearch, FiHome, FiBriefcase, FiShoppingBag, FiEdit2, FiTrash2, FiCheck, FiPlus } from 'react-icons/fi';
import { Autocomplete, useJsApiLoader } from '@react-google-maps/api';
import { toast } from 'react-hot-toast';
import { vendorTheme as themeColors } from '../../../../theme';
import vendorService from '../../../../services/vendorService';
import Header from '../../components/layout/Header';
import LogoLoader from '../../../../components/common/LogoLoader';
import LocationPicker from '../../../user/pages/Checkout/components/LocationPicker';

const libraries = ['places', 'geometry'];
const LABELS = [
  { id: 'Shop', Icon: FiShoppingBag },
  { id: 'Home', Icon: FiHome },
  { id: 'Office', Icon: FiBriefcase },
  { id: 'Other', Icon: FiMapPin }
];
const iconFor = (label) => (LABELS.find((l) => l.id === label) || LABELS[3]).Icon;

const lineOf = (a) => a.fullAddress || [a.addressLine1, a.addressLine2, a.city, a.state, a.pincode].filter(Boolean).join(', ');

const AddressManagement = () => {
  const [view, setView] = useState('list'); // 'list' | 'form'
  const [addresses, setAddresses] = useState([]);
  const [max, setMax] = useState(5);
  const [loadingList, setLoadingList] = useState(true);
  const [editing, setEditing] = useState(null); // address being edited, null = new
  const [confirmDelete, setConfirmDelete] = useState(null);

  // form state
  const [label, setLabel] = useState('Shop');
  const [houseNumber, setHouseNumber] = useState('');
  const [landmark, setLandmark] = useState('');
  const [makePrimary, setMakePrimary] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null); // { lat, lng, address, components }
  const [searchQuery, setSearchQuery] = useState('');
  const [autocomplete, setAutocomplete] = useState(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries,
    language: localStorage.getItem('zippto_language') || 'en'
  });

  const load = async () => {
    try {
      const res = await vendorService.getAddresses();
      if (res.success) { setAddresses(res.data || []); if (res.max) setMax(res.max); }
    } catch {
      toast.error('Could not load your addresses');
    } finally {
      setLoadingList(false);
    }
  };
  useEffect(() => { load(); }, []);

  const openForm = (addr = null) => {
    setEditing(addr);
    setLabel(addr?.label || (addresses.length === 0 ? 'Shop' : 'Other'));
    setHouseNumber(addr?.addressLine1 || '');
    setLandmark(addr?.landmark || '');
    setMakePrimary(!!addr?.isPrimary);
    const text = addr ? lineOf(addr) : '';
    setSearchQuery(text);
    setSelectedLocation(addr && addr.lat != null && addr.lng != null ? { lat: Number(addr.lat), lng: Number(addr.lng), address: text } : null);
    setView('form');
  };


  const handleLocationSelect = (location) => {
    setSelectedLocation(location);
    setSearchQuery(location.address);
  };

  const onPlaceChanged = () => {
    if (!autocomplete) return;
    const place = autocomplete.getPlace();
    if (place.geometry) {
      setSelectedLocation({
        lat: place.geometry.location.lat(),
        lng: place.geometry.location.lng(),
        address: place.formatted_address,
        components: place.address_components
      });
      setSearchQuery(place.formatted_address);
    }
  };

  const handleSave = async () => {
    if (busy.current) return;
    if (!searchQuery || !selectedLocation) return toast.error('Please select an address on the map');

    let city = editing?.city || '';
    let state = editing?.state || '';
    let pincode = editing?.pincode || '';
    let area = editing?.addressLine2 || '';
    selectedLocation.components?.forEach((c) => {
      if (c.types.includes('locality')) city = c.long_name;
      if (c.types.includes('administrative_area_level_1')) state = c.long_name;
      if (c.types.includes('postal_code')) pincode = c.long_name;
      if (c.types.includes('sublocality')) area = c.long_name;
    });

    const payload = {
      label,
      fullAddress: selectedLocation.address || searchQuery,
      addressLine1: houseNumber,
      addressLine2: area,
      city, state, pincode,
      landmark,
      lat: selectedLocation.lat,
      lng: selectedLocation.lng,
      isPrimary: makePrimary
    };

    busy.current = true;
    setSaving(true);
    try {
      const res = editing
        ? await vendorService.updateAddressById(editing._id, payload)
        : await vendorService.addAddress(payload);
      if (res.success) {
        setAddresses(res.data || []);
        toast.success(editing ? 'Address updated' : 'Address added');
        setView('list');
      } else {
        toast.error(res.message || 'Failed to save address');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save address');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const setPrimary = async (a) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await vendorService.makeAddressPrimary(a._id);
      if (res.success) { setAddresses(res.data || []); toast.success('Primary address changed'); }
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not change the primary address');
    } finally { busy.current = false; }
  };

  const doDelete = async () => {
    const a = confirmDelete;
    if (!a || busy.current) return;
    busy.current = true;
    try {
      const res = await vendorService.deleteAddress(a._id);
      if (res.success) { setAddresses(res.data || []); toast.success('Address deleted'); }
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not delete the address');
    } finally { busy.current = false; setConfirmDelete(null); }
  };

  if (loadingList) return <LogoLoader />;

  return (
    <div className="min-h-screen pb-28" style={{ background: themeColors.backgroundGradient }}>
      <Header title={view === 'form' ? (editing ? 'Edit address' : 'Add address') : 'My addresses'} showBack onBack={view === 'form' ? () => setView('list') : undefined} />

      {view === 'list' ? (
        <main className="px-4 py-4">
          <p className="mb-3 text-xs text-gray-500">
            {addresses.length === 0
              ? 'Add the place customers can find you at.'
              : `${addresses.length} saved ${addresses.length === 1 ? 'place' : 'places'}. Your primary address is used to match you with nearby jobs.`}
          </p>

          {addresses.length === 0 ? (
            <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm">
              <FiMapPin className="mx-auto mb-3 h-8 w-8 text-gray-300" />
              <p className="text-sm font-semibold text-gray-800">No saved addresses</p>
              <p className="mt-1 text-xs text-gray-500">Add one so customers and bookings can find you.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {addresses.map((a) => {
                const Icon = iconFor(a.label);
                return (
                  <li key={a._id} className={`rounded-2xl border bg-white p-4 shadow-sm ${a.isPrimary ? 'border-gray-900' : 'border-gray-100'}`}>
                    <div className="flex items-start gap-3">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${a.isPrimary ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600'}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-gray-900">{a.label}</p>
                          {a.isPrimary && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                              <FiCheck className="h-3 w-3" /> Primary
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-gray-600">
                          {a.addressLine1 ? `${a.addressLine1}, ` : ''}{lineOf(a)}
                        </p>
                        {a.landmark && <p className="mt-0.5 text-[11px] text-gray-400">Landmark: {a.landmark}</p>}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-3">
                      <button onClick={() => openForm(a)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700">
                        <FiEdit2 className="h-3.5 w-3.5" /> Edit
                      </button>
                      {!a.isPrimary && (
                        <button onClick={() => setPrimary(a)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700">
                          Make primary
                        </button>
                      )}
                      {addresses.length > 1 && (
                        <button onClick={() => setConfirmDelete(a)} className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-600">
                          <FiTrash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-5 pt-3" style={{ background: 'linear-gradient(to top, rgba(255,255,255,0.95) 60%, transparent)' }}>
            <button
              onClick={() => openForm(null)}
              disabled={addresses.length >= max}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold text-white disabled:opacity-50"
              style={{ background: themeColors.button }}
            >
              <FiPlus className="h-5 w-5" />
              {addresses.length >= max ? `Limit of ${max} addresses reached` : 'Add new address'}
            </button>
          </div>
        </main>
      ) : (
        <main className="px-4 py-4 space-y-4">
          {/* Label */}
          <div className="flex gap-2">
            {LABELS.map(({ id, Icon }) => (
              <button
                key={id}
                onClick={() => setLabel(id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-colors ${label === id ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-600'}`}
              >
                <Icon className="h-4 w-4" /> {id}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
            <LocationPicker onLocationSelect={handleLocationSelect} initialPosition={selectedLocation} />
          </div>

          <div className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700">Street address / area</label>
              {isLoaded ? (
                <Autocomplete
                  onLoad={setAutocomplete}
                  onPlaceChanged={onPlaceChanged}
                  options={{ componentRestrictions: { country: 'in' }, fields: ['formatted_address', 'geometry', 'name', 'address_components'] }}
                >
                  <div className="relative">
                    <FiSearch className="absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search for area, street name..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full rounded-lg border-2 border-gray-200 py-3 pl-10 pr-4 text-sm focus:border-gray-900 focus:outline-none"
                    />
                  </div>
                </Autocomplete>
              ) : (
                <input disabled placeholder="Loading Maps..." className="w-full rounded-lg border-2 bg-gray-100 py-3 pl-4 text-sm" />
              )}
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700">Shop / building number</label>
              <div className="relative">
                <FiHome className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="e.g. Shop 101, Complex B"
                  value={houseNumber}
                  onChange={(e) => setHouseNumber(e.target.value)}
                  className="w-full rounded-lg border-2 border-gray-200 py-3 pl-10 pr-4 text-sm focus:border-gray-900 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700">Landmark <span className="font-normal text-gray-400">(optional)</span></label>
              <input
                type="text"
                placeholder="e.g. Near Central Mall"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                className="w-full rounded-lg border-2 border-gray-200 px-4 py-3 text-sm focus:border-gray-900 focus:outline-none"
              />
            </div>

            {selectedLocation && (
              <p className="text-xs text-gray-400">Lat/Lng: {selectedLocation.lat?.toFixed(5)}, {selectedLocation.lng?.toFixed(5)}</p>
            )}

            {addresses.length > 0 && !(editing && editing.isPrimary) && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} />
                Use as my primary address
              </label>
            )}

            <button
              onClick={handleSave}
              disabled={!searchQuery || !selectedLocation || saving}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: themeColors.button }}
            >
              <FiSave className="h-5 w-5" />
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Save address'}
            </button>
          </div>
        </main>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setConfirmDelete(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-gray-900">Delete this address?</h3>
            <p className="mt-1 text-sm text-gray-600">Your {confirmDelete.label} address will be removed.{confirmDelete.isPrimary ? ' Another saved address becomes your primary.' : ''}</p>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setConfirmDelete(null)} className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-700">Cancel</button>
              <button onClick={doDelete} className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AddressManagement;
