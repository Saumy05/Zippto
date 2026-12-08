import React, { useState, useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiUser, FiPhone, FiMail, FiBriefcase, FiStar, FiSettings, FiChevronRight, FiLogOut, FiGlobe, FiMapPin, FiCheckCircle, FiClock, FiInfo } from 'react-icons/fi';
import { FaWallet } from 'react-icons/fa';
import { toast } from 'react-hot-toast';
import { vendorTheme as themeColors } from '../../../../theme';
import { vendorAuthService } from '../../../../services/authService';
import { useLanguage } from '../../../../context/LanguageContext';
import Header from '../../components/layout/Header';
import LogoLoader from '../../../../components/common/LogoLoader';
import LogoutConfirmModal from '../../../../components/common/LogoutConfirmModal';

const Profile = () => {
  const navigate = useNavigate();
  const { openLanguageModal } = useLanguage();

  const menuGroups = [
    {
      title: 'Work',
      items: [
        { id: 1, label: 'My services & radius', icon: FiBriefcase, path: '/vendor/manage-services' },
        { id: 2, label: 'Wallet & payouts', icon: FaWallet, path: '/vendor/wallet' },
        { id: 3, label: 'My ratings', icon: FiStar, path: '/vendor/my-ratings' }
      ]
    },
    {
      title: 'Account',
      items: [
        { id: 4, label: 'Manage address', icon: FiMapPin, path: '/vendor/address-management' },
        { id: 5, label: 'App language / भाषा', icon: FiGlobe, action: openLanguageModal },
        { id: 6, label: 'Settings', icon: FiSettings, path: '/vendor/settings' },
        { id: 7, label: 'About Zippto', icon: FiInfo, path: '/vendor/about-zippto' }
      ]
    }
  ];

  const [profile, setProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState(null);

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');
    const bgStyle = themeColors.backgroundGradient;

    if (html) html.style.background = bgStyle;
    if (body) body.style.background = bgStyle;
    if (root) root.style.background = bgStyle;

    return () => {
      if (html) html.style.background = '';
      if (body) body.style.background = '';
      if (root) root.style.background = '';
    };
  }, []);

  useEffect(() => {
    const fetchProfile = async () => {
      // Try to load from local storage first for immediate display
      const storedVendorData = JSON.parse(localStorage.getItem('vendorData') || '{}');
      if (storedVendorData && Object.keys(storedVendorData).length > 0) {
        setProfile({
          name: storedVendorData.name || 'Vendor Name',
          businessName: storedVendorData.businessName || null,
          phone: storedVendorData.phone || '',
          email: storedVendorData.email || '',
          address: storedVendorData.address ?
            (typeof storedVendorData.address === 'string' ? storedVendorData.address :
              `${storedVendorData.address.addressLine1 || ''} ${storedVendorData.address.addressLine2 || ''} ${storedVendorData.address.city || ''} ${storedVendorData.address.state || ''} ${storedVendorData.address.pincode || ''}`.trim() || 'Not set')
            : 'Not set',
          rating: storedVendorData.rating || 0,
          totalJobs: storedVendorData.totalJobs || 0,
          completionRate: storedVendorData.completionRate || 0,
          serviceCategory: storedVendorData.service || '',
          skills: [],
          photo: storedVendorData.profilePhoto || null,
          approvalStatus: storedVendorData.approvalStatus,
          isPhoneVerified: storedVendorData.isPhoneVerified || false,
          isEmailVerified: storedVendorData.isEmailVerified || false
        });
        setIsLoading(false); // Show content immediately
      }

      setError(null);
      try {
        const response = await vendorAuthService.getProfile();
        if (response.success) {
          const vendorData = response.vendor;
          // Format address
          const addressString = vendorData.address
            ? (typeof vendorData.address === 'string' ? vendorData.address :
              `${vendorData.address.addressLine1 || ''} ${vendorData.address.addressLine2 || ''} ${vendorData.address.city || ''} ${vendorData.address.state || ''} ${vendorData.address.pincode || ''}`.trim() || 'Not set')
            : 'Not set';

          setProfile({
            name: vendorData.name || 'Vendor Name',
            businessName: vendorData.businessName || null,
            phone: vendorData.phone || '',
            email: vendorData.email || '',
            address: addressString,
            rating: vendorData.rating || 0,
            totalJobs: vendorData.totalJobs || 0,
            completionRate: vendorData.completionRate || 0,
            serviceCategory: vendorData.service || '',
            skills: [],
            photo: vendorData.profilePhoto || null,
            approvalStatus: vendorData.approvalStatus,
            isPhoneVerified: vendorData.isPhoneVerified || false,
            isEmailVerified: vendorData.isEmailVerified || false
          });
          localStorage.setItem('vendorData', JSON.stringify(vendorData));
        } else {
          // If API fails but we have local data, stick with it?
          if (!storedVendorData || Object.keys(storedVendorData).length === 0) {
            setError(response.message || 'Failed to fetch profile');
            toast.error(response.message || 'Failed to fetch profile');
          }
        }
      } catch (err) {
        console.error('Error fetching vendor profile:', err);
        if (!storedVendorData || Object.keys(storedVendorData).length === 0) {
          setError(err.response?.data?.message || 'Failed to fetch profile');
          toast.error(err.response?.data?.message || 'Failed to fetch profile');
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchProfile();
    window.addEventListener('vendorDataUpdated', fetchProfile);
    window.addEventListener('vendorProfileUpdated', fetchProfile);

    return () => {
      window.removeEventListener('vendorDataUpdated', fetchProfile);
      window.removeEventListener('vendorProfileUpdated', fetchProfile);
    };
  }, []);

  if (isLoading) {
    return <LogoLoader />;
  }

  if (error && !profile) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: themeColors.backgroundGradient }}>
        <div className="text-center p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-2">Error loading profile</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-3 rounded-xl text-white font-semibold transition-all duration-300 hover:opacity-90"
            style={{ backgroundColor: themeColors.button }}
          >
            Refresh Page
          </button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return null;
  }

  const status = profile.approvalStatus;
  const statusChip = status === 'approved'
    ? { text: 'Verified partner', cls: 'bg-emerald-50 text-emerald-700', Icon: FiCheckCircle }
    : status === 'rejected'
      ? { text: 'Rejected', cls: 'bg-rose-50 text-rose-700', Icon: FiClock }
      : { text: 'Under review', cls: 'bg-amber-50 text-amber-700', Icon: FiClock };

  return (
    <div className="min-h-screen pb-24" style={{ background: themeColors.backgroundGradient }}>
      <Header title="Profile" />

      <main className="px-4 pt-4 pb-6 space-y-4">
        {/* Who you are: tap for the full profile */}
        <button
          type="button"
          onClick={() => navigate('/vendor/profile/details')}
          className="flex w-full items-center gap-3.5 rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm active:scale-[0.99] transition-transform"
        >
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 text-gray-500">
            {profile.photo ? (
              <img src={profile.photo} alt={profile.name} className="h-full w-full object-cover" />
            ) : (
              <span className="text-lg font-bold text-gray-600">{(profile.name || 'V')[0].toUpperCase()}</span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold text-gray-900">{profile.name}</p>
            {profile.businessName && <p className="truncate text-xs text-gray-500">{profile.businessName}</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusChip.cls}`}>
                <statusChip.Icon className="h-3 w-3" /> {statusChip.text}
              </span>
              {profile.rating > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  <FiStar className="h-3 w-3 fill-amber-400 text-amber-500" /> {profile.rating.toFixed(1)}
                </span>
              )}
            </div>
            <div className="mt-2 space-y-0.5 text-xs text-gray-600">
              {profile.phone && <p className="flex items-center gap-1.5"><FiPhone className="h-3 w-3 text-gray-400" /> {profile.phone}</p>}
              {profile.email && <p className="flex items-center gap-1.5 break-all"><FiMail className="h-3 w-3 text-gray-400" /> {profile.email}</p>}
            </div>
          </div>

          <FiChevronRight className="h-5 w-5 shrink-0 text-gray-300" />
        </button>

        {/* Grouped menu */}
        {menuGroups.map((group) => (
          <section key={group.title}>
            <h3 className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{group.title}</h3>
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => (item.action ? item.action() : navigate(item.path))}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-gray-50"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600">
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="flex-1 text-sm font-medium text-gray-900">{item.label}</span>
                      <FiChevronRight className="h-4 w-4 text-gray-300" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {/* Logout opens a confirmation first */}
        <button
          type="button"
          onClick={() => setShowLogoutModal(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white py-3 text-sm font-semibold text-rose-600 active:bg-rose-50 transition-colors"
        >
          <FiLogOut className="h-[18px] w-[18px]" />
          Log out
        </button>
        <p className="text-center text-[11px] text-gray-400">Zippto Partner</p>
      </main>

      <LogoutConfirmModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={async () => {
          try {
            setIsLoggingOut(true);
            await vendorAuthService.logout();
          } catch (error) {
            // fallback
          } finally {
            localStorage.removeItem('vendorAccessToken');
            localStorage.removeItem('vendorRefreshToken');
            localStorage.removeItem('vendorData');
            setIsLoggingOut(false);
            setShowLogoutModal(false);
            toast.success('Logged out successfully');
            navigate('/vendor/login');
          }
        }}
        isLoading={isLoggingOut}
        title="Log Out of Partner Portal?"
        message="Are you sure you want to log out? You will need to sign in again to receive new customer bookings and manage active jobs."
      />

    </div>
  );
};

export default Profile;

