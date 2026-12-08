import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, memo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FiBriefcase, FiUsers, FiBell, FiArrowRight, FiUser, FiClock, FiMapPin, FiCheckCircle, FiTrendingUp, FiChevronRight, FiShield, FiStar, FiPlusCircle, FiSettings, FiHelpCircle, FiSliders, FiDollarSign, FiLayers } from 'react-icons/fi';
import { FaWallet } from 'react-icons/fa';
import { vendorTheme as themeColors } from '../../../../theme';
import Header from '../../components/layout/Header';
import { vendorDashboardService } from '../../services/dashboardService';
import { vendorAuthService } from '../../../../services/authService';
import { acceptBooking, rejectBooking, getPendingAlerts } from '../../services/bookingService';
// Booking alert handled globally
import { toast } from 'react-hot-toast';
import { io } from 'socket.io-client';
import { updateAvailability, getAvailability } from '../../services/availabilityService';

import { registerFCMToken } from '../../../../services/pushNotificationService';
import LogoLoader from '../../../../components/common/LogoLoader';
import StatsCards from './components/StatsCards';
import PendingBookings from './components/PendingBookings';


const SOCKET_URL = import.meta.env.VITE_API_BASE_URL?.replace(/\/api$/, '') || 'http://localhost:5000';

// Last dashboard response, kept across tab switches (the page unmounts when you leave it). Revisiting
// shows this instantly and refreshes quietly in the background, like other apps. Keyed by vendor so
// another account never sees the previous one's numbers.
let dashboardCache = null; // { vendorKey, response }
const currentVendorKey = () => {
  try {
    const v = JSON.parse(localStorage.getItem('vendorData') || '{}');
    return String(v._id || v.id || '');
  } catch (e) {
    return '';
  }
};

const Dashboard = memo(() => {
  const navigate = useNavigate();
  const location = useLocation();

  // Helper function to convert hex to rgba
  const hexToRgba = (hex, alpha) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const [stats, setStats] = useState({
    todayEarnings: 0,
    activeJobs: 0,
    pendingAlerts: 0,
    totalEarnings: 0,
    completedJobs: 0,
    rating: 0,
    totalReviews: 0,
  });

  // Dynamic Tier & Satisfaction calculations
  const tierBadge = useMemo(() => {
    if (stats.rating >= 4.8 && stats.completedJobs >= 10) {
      return { label: 'Top Tier', color: 'bg-emerald-50 text-emerald-700 border-emerald-200/60' };
    }
    if (stats.rating >= 4.5 && stats.completedJobs >= 5) {
      return { label: 'Pro Partner', color: 'bg-blue-50 text-blue-700 border-blue-200/60' };
    }
    if (stats.completedJobs > 0) {
      return { label: 'Active Partner', color: 'bg-indigo-50 text-indigo-700 border-indigo-200/60' };
    }
    return { label: 'New Partner', color: 'bg-slate-100 text-slate-600 border-slate-200' };
  }, [stats.rating, stats.completedJobs]);

  const customerSatisfaction = useMemo(() => {
    if (!stats.totalReviews || stats.totalReviews === 0 || !stats.rating || stats.rating === 0) {
      return { percentage: 0, label: 'No reviews yet', barColor: 'bg-slate-300', textColor: 'text-slate-400' };
    }
    const pct = Math.min(100, Math.round((stats.rating / 5) * 100));
    return {
      percentage: pct,
      label: `${pct}% Positive`,
      barColor: pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-amber-500' : 'bg-red-500',
      textColor: pct >= 80 ? 'text-emerald-600' : pct >= 60 ? 'text-amber-600' : 'text-red-600',
    };
  }, [stats.rating, stats.totalReviews]);
  const [vendorProfile, setVendorProfile] = useState(() => {
    const profile = JSON.parse(localStorage.getItem('vendorData') || '{}');
    return {
      name: profile.name || 'Vendor Name',
      businessName: profile.businessName || 'Business Name',
      photo: profile.profilePhoto || null,
      service: profile.service || [],
      approvalStatus: profile.approvalStatus || 'pending'
    };
  });
  const [isOnline, setIsOnline] = useState(false);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [recentJobs, setRecentJobs] = useState([]);
  const [pendingBookings, setPendingBookings] = useState([]);
  const [loading, setLoading] = useState(() => !(dashboardCache && dashboardCache.vendorKey === currentVendorKey()));
  const [error, setError] = useState('');
  const [globalConfig, setGlobalConfig] = useState({ maxSearchTime: 5, waveDuration: 60 });

  const ignoredBookingIds = useRef(new Set());

  // Set background gradient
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



  // Process API response - extracted to avoid duplication
  const processApiResponse = useCallback((response) => {
    if (!response.success) return;

    const { stats: apiStats, recentBookings, config } = response.data;
    if (config) setGlobalConfig(config);

    // Separate requested/searching bookings from other bookings
    const requestedBookings = (recentBookings || []).filter(booking => {
      const status = booking.status?.toLowerCase();
      return status === 'requested' || status === 'searching';
    });
    const otherBookings = (recentBookings || []).filter(booking => {
      const status = booking.status?.toLowerCase();
      return status !== 'requested' && status !== 'searching';
    });

    // Build pending bookings map
    const mergedMap = new Map();
    const vendorData = JSON.parse(localStorage.getItem('vendorData') || '{}');
    const vendorId = vendorData._id || vendorData.id;

    requestedBookings.forEach(b => {
      const id = String(b._id || b.id);

      // Find distance for this vendor if available
      let distance = 'N/A';
      if (b.potentialVendors && vendorId) {
        const potentialVendor = b.potentialVendors.find(pv =>
          String(pv.vendorId?._id || pv.vendorId) === String(vendorId)
        );
        if (potentialVendor && potentialVendor.distance) {
          distance = `${potentialVendor.distance.toFixed(1)} km`;
        }
      }

      mergedMap.set(id, {
        ...b, // Spread first!
        id,
        serviceName: b.serviceName || b.serviceId?.title || 'New Booking Request',
        serviceCategory: b.serviceCategory || b.serviceId?.categoryId?.title || 'General Service',
        customerName: b.userId?.name || 'Customer',
        location: {
          address: b.address?.addressLine1 || 'Address not available',
          distance: distance
        },
        // Prioritize vendorEarnings, fallback to 90% of finalAmount if it's not a free plan (finalAmount > 0)
        price: (b.vendorEarnings > 0 ? b.vendorEarnings : (b.finalAmount > 0 ? b.finalAmount * 0.9 : 0)).toFixed(2),
        vendorEarnings: b.vendorEarnings, // Ensure it's explicitly passed
        timeSlot: {
          date: new Date(b.scheduledDate).toLocaleDateString(),
          time: b.scheduledTime || 'Time not set'
        },
        status: b.status,
        expiresAt: b.expiresAt || (b.createdAt && config ? new Date(new Date(b.createdAt).getTime() + (config.maxSearchTime || 5) * 60000).toISOString() : null)
      });
    });

    // Filter out locally ignored bookings
    const finalMap = new Map();
    mergedMap.forEach((value, key) => {
      if (!ignoredBookingIds.current.has(key)) {
        finalMap.set(key, value);
      }
    });

    // Merge with local storage to avoid losing real-time updates that haven't hit API yet
    const localPending = JSON.parse(localStorage.getItem('vendorPendingJobs') || '[]');
    const apiPending = Array.from(finalMap.values());
    const mergedPending = [...apiPending];

    localPending.forEach(localJob => {
      const id = String(localJob.id || localJob._id);
      if (!mergedPending.find(job => String(job.id || job._id) === id) && !ignoredBookingIds.current.has(id)) {

        const createdAt = localJob.createdAt ? new Date(localJob.createdAt).getTime() : Date.now();
        const expiresAt = localJob.expiresAt || (localJob.createdAt && config ? new Date(createdAt + (config.maxSearchTime || 5) * 60000).toISOString() : null);
        const isExpired = (expiresAt && new Date(expiresAt) <= new Date()) || (Date.now() - createdAt > 300000);

        const lowerStatus = String(localJob.status || '').toLowerCase();

        if (!isExpired && (lowerStatus === 'requested' || lowerStatus === 'searching')) {
          mergedPending.push({
            ...localJob,
            id,
            serviceName: localJob.serviceName || localJob.serviceId?.title || 'New Booking Request',
            serviceCategory: localJob.serviceCategory || localJob.serviceId?.categoryId?.title || 'General Service',
            customerName: localJob.customerName || localJob.userId?.name || 'Customer',
            expiresAt
          });
        }
      }
    });

    setPendingBookings(mergedPending);
    localStorage.setItem('vendorPendingJobs', JSON.stringify(mergedPending));

    // Update stats
    setStats({
      todayEarnings: apiStats.vendorEarnings || 0,
      activeJobs: apiStats.inProgressBookings || 0,
      pendingAlerts: mergedPending.length,
      totalEarnings: apiStats.vendorEarnings || 0,
      completedJobs: apiStats.completedBookings || 0,
      rating: apiStats.rating || 0,
      totalReviews: apiStats.totalReviews || 0,
    });

    // Recent jobs (non-requested)
    const recentJobsData = otherBookings.slice(0, 3).map(booking => ({
      id: booking._id,
      serviceType: booking.serviceId?.title || 'Service',
      customerName: booking.userId?.name || 'Customer',
      location: booking.address?.addressLine1 || 'Address not available',
      price: (booking.vendorEarnings > 0 ? booking.vendorEarnings : (booking.finalAmount ? booking.finalAmount * 0.9 : 0)).toFixed(2),
      vendorEarnings: booking.vendorEarnings,
      timeSlot: {
        date: new Date(booking.scheduledDate).toLocaleDateString(),
        time: booking.scheduledTime || 'Time not set'
      },
      status: booking.status,
    }));
    setRecentJobs(recentJobsData);

    // Load vendor profile from localStorage (once)
    const profile = JSON.parse(localStorage.getItem('vendorData') || '{}');
    setVendorProfile(prev => ({
      name: profile.name || prev.name,
      businessName: profile.businessName || prev.businessName,
      photo: profile.profilePhoto || prev.photo,
      service: profile.service || prev.service,
      approvalStatus: profile.approvalStatus || prev.approvalStatus
    }));
  }, []);

  // Main data loader - useCallback to prevent recreation
  const loadDashboardData = useCallback(async (showSpinner = true) => {
    try {
      if (showSpinner) setLoading(true);
      setError(null);

      const [response] = await Promise.all([
        vendorDashboardService.getDashboardStats(),
        getPendingAlerts().catch(() => [])
      ]);
      dashboardCache = { vendorKey: currentVendorKey(), response };
      processApiResponse(response);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
      setError(String(err.message || 'Failed to load dashboard data'));
    } finally {
      setLoading(false);
    }
  }, [processApiResponse]);

  useEffect(() => {
    if (dashboardCache && dashboardCache.vendorKey === currentVendorKey()) {
      // Show the last known data straight away, then refresh without a spinner
      processApiResponse(dashboardCache.response);
      setLoading(false);
      loadDashboardData(false);
    } else {
      loadDashboardData();
    }

    // Fetch latest vendor profile to sync approval status
    vendorAuthService.getProfile()
      .then(res => {
        if (res?.vendor) {
          setVendorProfile(prev => ({
            ...prev,
            name: res.vendor.name || prev.name,
            businessName: res.vendor.businessName || prev.businessName,
            photo: res.vendor.profilePhoto || prev.photo,
            service: res.vendor.service || prev.service,
            approvalStatus: res.vendor.approvalStatus || prev.approvalStatus
          }));
          if (res.vendor.approvalStatus !== 'approved') {
            setIsOnline(false);
          }
        }
      })
      .catch(() => {/* silently ignore */});

    // Fetch initial availability status
    getAvailability()
      .then(({ isOnline: online }) => {
        const profile = JSON.parse(localStorage.getItem('vendorData') || '{}');
        const isApproved = (profile.approvalStatus || '').toLowerCase() === 'approved';
        setIsOnline(isApproved ? online : false);
      })
      .catch(() => {/* silently ignore — defaults to offline */});
  }, [loadDashboardData, processApiResponse]);

  // Check for redirected state (to open a specific alert modal)
  useEffect(() => {
    if (location.state?.openBookingId && pendingBookings.length > 0) {
      const bId = String(location.state.openBookingId);
      const booking = pendingBookings.find(b => String(b.id || b._id) === bId);
      if (booking) {
        // Same global alert the socket path uses (the old local state setter no longer exists)
        window.dispatchEvent(new CustomEvent('showDashboardBookingAlert', { detail: booking }));
        // Clear state to avoid reopening on refresh
        navigate(location.pathname, { replace: true, state: {} });
      }
    }
  }, [location.state, pendingBookings, navigate]);

  // Listen for real-time updates via window events (dispatched by useAppNotifications)
  useEffect(() => {
    const handleUpdate = () => {
      loadDashboardData(false); // false = don't show spinner for background refresh
    };

    // Ask for notification permission and register FCM
    registerFCMToken('vendor', true).catch(err => console.error('FCM registration failed:', err));

    // Listen for custom dashboard events from SocketContext
    const handleShowAlert = (e) => {
      // e.detail contains the new booking job
      if (e.detail) {
        // Also add to pending if not present
        setPendingBookings(prev => {
          if (prev.find(b => b.id === e.detail.id)) return prev;
          return [e.detail, ...prev];
        });
      }
    };

    const handleRemoveBooking = (e) => {
      if (e.detail?.id) {
        const idToRemove = String(e.detail.id);

        // Add to ignored list so it doesn't come back on next fetch
        ignoredBookingIds.current.add(idToRemove);

        // Remove from pending bookings state immediately
        setPendingBookings(prev => prev.filter(b => String(b.id || b._id) !== idToRemove));

        // Remove from recent jobs state
        setRecentJobs(prev => prev.filter(b => String(b.id || b._id) !== idToRemove));

        // Remove from localStorage
        const pendingJobs = JSON.parse(localStorage.getItem('vendorPendingJobs') || '[]');
        const updatedPending = pendingJobs.filter(job => String(job.id || job._id) !== idToRemove);
        localStorage.setItem('vendorPendingJobs', JSON.stringify(updatedPending));
      }
    };

    const handleStatusUpdate = (e) => {
      const { approvalStatus, message } = e.detail || {};
      if (approvalStatus) {
        setVendorProfile(prev => ({ ...prev, approvalStatus }));
        if (approvalStatus === 'approved') {
          toast.success(
            <div className="flex flex-col">
              <span className="font-bold">🎉 Account Approved!</span>
              <span className="text-xs">You can now go online and start accepting customer bookings.</span>
            </div>,
            { duration: 7000 }
          );
        } else if (approvalStatus === 'rejected') {
          toast.error(message || 'Your vendor account application was rejected.', { duration: 7000 });
        }
      }
    };

    window.addEventListener('vendorJobsUpdated', handleUpdate);
    window.addEventListener('vendorStatsUpdated', handleUpdate);
    window.addEventListener('showDashboardBookingAlert', handleShowAlert);
    window.addEventListener('removeVendorBooking', handleRemoveBooking);
    window.addEventListener('vendorStatusUpdated', handleStatusUpdate);

    return () => {
      window.removeEventListener('vendorJobsUpdated', handleUpdate);
      window.removeEventListener('vendorStatsUpdated', handleUpdate);
      window.removeEventListener('showDashboardBookingAlert', handleShowAlert);
      window.removeEventListener('removeVendorBooking', handleRemoveBooking);
      window.removeEventListener('vendorStatusUpdated', handleStatusUpdate);
    };
  }, [loadDashboardData]);


  // Alert Action Handlers
  const handleAcceptAlert = async (bookingId) => {
    try {
      const response = await acceptBooking(bookingId);
      if (response.success) {
        toast.success('Booking accepted successfully!');
        setPendingBookings(prev => prev.filter(b => String(b.id || b._id) !== String(bookingId)));

        // Sync localStorage
        const pendingJobs = JSON.parse(localStorage.getItem('vendorPendingJobs') || '[]');
        const updated = pendingJobs.filter(b => String(b.id || b._id) !== String(bookingId));
        localStorage.setItem('vendorPendingJobs', JSON.stringify(updated));

        window.dispatchEvent(new CustomEvent('removeVendorBooking', { detail: { id: bookingId } }));
        window.dispatchEvent(new Event('vendorStatsUpdated'));
        navigate(`/vendor/booking/${bookingId}`);
      }
    } catch (error) {
      console.error('Error accepting:', error);
      toast.error('Failed to accept booking');
    }
  };

  const handleRejectAlert = async (bookingId) => {
    try {
      const response = await rejectBooking(bookingId);
      if (response.success) {
        toast.success('Booking rejected');
        setPendingBookings(prev => prev.filter(b => String(b.id || b._id) !== String(bookingId)));

        // Sync localStorage
        const pendingJobs = JSON.parse(localStorage.getItem('vendorPendingJobs') || '[]');
        const updated = pendingJobs.filter(b => String(b.id || b._id) !== String(bookingId));
        localStorage.setItem('vendorPendingJobs', JSON.stringify(updated));

        window.dispatchEvent(new CustomEvent('removeVendorBooking', { detail: { id: bookingId } }));
      }
    } catch (error) {
      console.error('Error rejecting:', error);
      toast.error('Failed to reject booking');
    }
  };

  // Availability toggle handler
  const handleAvailabilityToggle = async () => {
    const isApproved = (vendorProfile.approvalStatus || '').toLowerCase() === 'approved';
    if (!isApproved) {
      toast(
        (t) => (
          <div className="flex flex-col gap-1">
            <span className="font-bold text-amber-800">Account Under Review</span>
            <span className="text-xs text-slate-600">
              Your profile documents are being verified by our team. You can go online once approved.
            </span>
          </div>
        ),
        { icon: '⏳', duration: 4500 }
      );
      return;
    }

    const next = !isOnline;
    setAvailabilityLoading(true);
    try {
      const res = await updateAvailability(next);
      if (res.success) {
        setIsOnline(next);
        toast.success(res.message);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update availability. Please try again.');
    } finally {
      setAvailabilityLoading(false);
    }
  };

  // Memoize quickActions to prevent recreation on every render
  const quickActions = useMemo(() => [
    {
      title: 'Active Jobs',
      icon: FiBriefcase,
      color: '#00a6a6',
      path: '/vendor/jobs',
      count: stats.activeJobs,
      subtitle: `${stats.activeJobs} running`,
    },
    {
      title: 'My Services',
      icon: FiLayers,
      color: '#29ad81',
      path: '/vendor/manage-services',
      subtitle: 'Catalog & Skills',
    },
    {
      title: 'Wallet',
      icon: FaWallet,
      color: '#F59E0B',
      path: '/vendor/wallet',
      subtitle: `₹${stats.totalEarnings.toLocaleString()} total`,
    },
  ], [stats.activeJobs, stats.totalEarnings]);

  const getStatusColor = (status) => {
    const s = String(status).toLowerCase();
    const statusColors = {
      'accepted': '#3B82F6',
      'confirmed': '#10B981',
      'assigned': '#8B5CF6',
      'journey_started': '#F59E0B',
      'visited': '#F59E0B',
      'in_progress': '#F59E0B',
      'work_done': '#10B981',
      'completed': '#10B981',
      'settlement_pending': '#F97316',
    };
    return statusColors[s] || '#6B7280';
  };

  const getStatusLabel = (status) => {
    const s = String(status).toLowerCase();
    const labels = {
      'requested': 'Requested',
      'searching': 'Searching',
      'accepted': 'Accepted',
      'confirmed': 'Confirmed',
      'assigned': 'Assigned',
      'journey_started': 'On the way',
      'visited': 'Visited',
      'in_progress': 'In Progress',
      'work_done': 'Work Done',
      'completed': 'Completed',
      'settlement_pending': 'Settlement',
      'cancelled': 'Cancelled',
      'rejected': 'Rejected'
    };
    return labels[s] || status;
  };

  // Show loading state
  if (loading) {
    return <LogoLoader />;
  }

  // Show error state
  if (error) {
    return (
      <div className="min-h-screen pb-20 flex items-center justify-center" style={{ background: themeColors.backgroundGradient }}>
        <div className="text-center px-6">
          <div className="text-red-400 text-4xl mb-4">⚠️</div>
          <h2 className="text-white text-lg font-semibold mb-2">Failed to Load Dashboard</h2>
          <p className="text-gray-300 mb-6">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="bg-white text-gray-900 px-6 py-3 rounded-lg font-medium hover:bg-gray-100 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }



  const isPending = (vendorProfile.approvalStatus || 'pending').toLowerCase() === 'pending';
  const isRejected = (vendorProfile.approvalStatus || '').toLowerCase() === 'rejected';

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 pb-28">
      <Header title="Dashboard" showBack={false} notificationCount={stats.pendingAlerts} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-6 space-y-3 sm:space-y-6">
        {/* Application Under Review Status Banner */}
        {isPending && (
          <div className="bg-gradient-to-r from-amber-50 via-amber-50/80 to-orange-50 border border-amber-200/90 rounded-3xl p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-2xs">
                  <FiClock className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-sm font-bold text-amber-950">
                      Application Under Review
                    </h3>
                    <span className="text-[10px] uppercase font-extrabold tracking-wider px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 border border-amber-300/60">
                      Pending Approval
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-amber-800/90 mt-1 max-w-2xl leading-relaxed font-medium">
                    Our team is reviewing your Aadhaar, PAN, and credentials. Online booking acceptance will be unlocked once approved (usually within 24–48 hours). You can set up your services and view your profile in the meantime.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                <button
                  onClick={() => navigate('/vendor/profile')}
                  className="px-3.5 py-2 text-xs font-bold text-amber-900 bg-white border border-amber-200 rounded-xl hover:bg-amber-100/60 transition-colors shadow-2xs cursor-pointer active:scale-95"
                >
                  View Profile
                </button>
                <button
                  onClick={() => navigate('/vendor/manage-services')}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-colors shadow-2xs cursor-pointer active:scale-95"
                >
                  Setup Services
                </button>
              </div>
            </div>

            {/* Verification Steps Stepper */}
            <div className="mt-4 pt-3.5 border-t border-amber-200/60 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                  ✓
                </span>
                <span className="font-semibold text-slate-700">Phone Verified</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                  ✓
                </span>
                <span className="font-semibold text-slate-700">Documents Submitted</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="w-5 h-5 rounded-full bg-amber-200 text-amber-800 flex items-center justify-center text-[11px] font-bold shrink-0 animate-pulse">
                  ⏳
                </span>
                <span className="font-bold text-amber-900">Admin Review (In Progress)</span>
              </div>
            </div>
          </div>
        )}

        {/* Vendor Hero Card (Clean Professional Enterprise Light Design) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-3 sm:p-8 shadow-sm relative overflow-hidden">
          {/* Subtle Decorative Backdrop Highlights */}
          <div className="absolute top-0 right-0 w-80 h-80 bg-teal-500/5 rounded-full blur-3xl pointer-events-none -mr-16 -mt-16" />
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-6">
            {/* Vendor Profile Info */}
            <div
              className="flex items-center gap-3 sm:gap-4 cursor-pointer group min-w-0"
              onClick={() => navigate('/vendor/profile')}
            >
              <div className="relative">
                <div className="w-10 h-10 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-gradient-to-br from-teal-500 to-teal-600 p-0.5 shadow-sm flex-shrink-0 overflow-hidden">
                  <div className="w-full h-full rounded-[14px] bg-teal-50 flex items-center justify-center overflow-hidden">
                    {vendorProfile.photo ? (
                      <img
                        src={vendorProfile.photo}
                        alt={vendorProfile.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <FiUser className="w-5 h-5 sm:w-9 sm:h-9 text-teal-700" />
                    )}
                  </div>
                </div>
                <div className={`absolute -bottom-1 -right-1 text-white p-0.5 sm:p-1 rounded-lg shadow-xs border-2 border-white transition-colors duration-300 ${isOnline && !isPending ? 'bg-emerald-500' : 'bg-slate-400'}`}>
                  <FiShield className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                </div>
              </div>

              <div>
                <h1 className="text-sm sm:text-xl font-extrabold text-slate-900 tracking-tight leading-tight truncate group-hover:text-teal-700 transition-colors">
                  {vendorProfile.name}
                </h1>
                <p className="text-[11px] sm:text-sm text-slate-500 font-medium truncate">
                  {vendorProfile.businessName}
                </p>
                <div className="flex items-center gap-1 sm:gap-1.5 mt-1 sm:mt-1.5 flex-wrap">
                  {isPending ? (
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      <FiClock className="w-3 h-3 text-amber-600 animate-pulse" />
                      Under Review
                    </span>
                  ) : isRejected ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                      Rejected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                      <FiShield className="w-3 h-3 text-teal-600" />
                      Verified Partner
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    <FiStar className="w-3 h-3 fill-amber-400 text-amber-500" />
                    {stats.rating > 0 ? (
                      <span>{stats.rating.toFixed(1)} Rating{stats.totalReviews > 0 ? ` (${stats.totalReviews})` : ''}</span>
                    ) : (
                      <span>No ratings yet</span>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Action CTA Buttons + Availability Toggle */}
            <div className="flex items-center gap-2 sm:gap-3 border-t md:border-t-0 pt-2.5 md:pt-0 border-slate-100">
              {/* ─── Availability Toggle ─── */}
              <button
                onClick={handleAvailabilityToggle}
                disabled={availabilityLoading}
                className={`relative flex items-center justify-center gap-2 w-[84px] py-1.5 sm:py-2.5 rounded-xl text-xs font-bold transition-all shadow-xs border ${
                  isPending
                    ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-90'
                    : isOnline
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 cursor-pointer active:scale-95'
                    : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200 cursor-pointer active:scale-95'
                }`}
                title={
                  isPending
                    ? 'Online mode locked while account is under review'
                    : isOnline
                    ? 'Click to go Offline'
                    : 'Click to go Online'
                }
              >
                {availabilityLoading ? (
                  <svg className="animate-spin h-2.5 w-2.5 shrink-0" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                  </svg>
                ) : (
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    {isOnline && !isPending && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isOnline && !isPending ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  </span>
                )}
                <span>{isOnline && !isPending ? 'Online' : 'Offline'}</span>
              </button>

              <button
                onClick={() => navigate('/vendor/manage-services')}
                className="flex-1 md:flex-none justify-center flex items-center gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all shadow-xs active:scale-95"
              >
                <FiSliders className="w-4 h-4" />
                Manage Services
              </button>
              <button
                onClick={() => navigate('/vendor/settings')}
                aria-label="Settings"
                title="Settings"
                className="flex items-center gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all active:scale-95"
              >
                <FiSettings className="w-4 h-4 text-slate-500" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </div>
          </div>

          {/* Incomplete Profile Prompt Banner */}
          {(!vendorProfile.service || vendorProfile.service.length === 0) && (
            <div
              onClick={() => navigate('/vendor/profile')}
              className="mt-6 bg-amber-50/90 border border-amber-200 rounded-2xl p-4 cursor-pointer hover:bg-amber-100/80 transition-colors flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                  <FiClock className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-amber-900 uppercase tracking-wide">Profile Action Required</p>
                  <p className="text-xs text-amber-800 font-medium">Add service categories to your profile to start receiving instant booking requests.</p>
                </div>
              </div>
              <FiArrowRight className="w-5 h-5 text-amber-800 shrink-0" />
            </div>
          )}
        </div>

        {/* Responsive 2-Column Main Dashboard Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-6">
          {/* Left Column (Main Stats & Jobs List) */}
          <div className="lg:col-span-2 space-y-3 sm:space-y-6">
            {/* Analytics Stats Grid (4 Cards) */}
            <StatsCards stats={stats} />

            {/* Pending Booking Alerts Section */}
            <PendingBookings
              bookings={pendingBookings}
              maxSearchTimeMins={globalConfig.maxSearchTime}
              setPendingBookings={setPendingBookings}
              setActiveAlertBooking={(booking) => {
                window.dispatchEvent(new CustomEvent('showDashboardBookingAlert', { detail: booking }));
              }}
            />

            {/* Active & Recent Jobs List */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-3.5 sm:p-6 space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 tracking-tight">Active & Recent Jobs</h2>
                  <p className="hidden sm:block text-xs text-slate-500 font-medium">Track ongoing assignments and dispatch progress</p>
                </div>
                {recentJobs.length > 0 && (
                  <button
                    onClick={() => navigate('/vendor/jobs')}
                    className="text-xs font-bold text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100/80 px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors"
                  >
                    View All Jobs
                  </button>
                )}
              </div>

              {recentJobs.length > 0 ? (
                <div className="space-y-2 sm:space-y-3">
                  {recentJobs.map((job) => (
                    <div
                      key={job.id}
                      onClick={() => navigate(`/vendor/booking/${job.id}`)}
                      className="bg-slate-50/70 hover:bg-slate-100/70 rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-slate-200/60 shadow-xs cursor-pointer transition-all duration-200 group"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                        <div className="flex items-start gap-2.5 sm:gap-3.5 min-w-0">
                          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-center text-teal-600 shrink-0 font-bold">
                            <FiUser className="w-5 h-5 text-teal-700" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <h3 className="text-sm font-bold text-slate-900 truncate group-hover:text-teal-700 transition-colors">
                                {job.customerName}
                              </h3>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-100/80 text-teal-800 uppercase">
                                {job.serviceType || 'Service'}
                              </span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700">
                                {getStatusLabel(job.status)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                              <span className="flex items-center gap-1">
                                <FiMapPin className="w-3.5 h-3.5 text-slate-400" />
                                {job.location}
                              </span>
                              <span className="flex items-center gap-1">
                                <FiClock className="w-3.5 h-3.5 text-slate-400" />
                                {job.timeSlot?.time || job.timeSlot?.date || 'Today'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-200/60">
                          <div className="text-left sm:text-right">
                            <p className="text-xs font-semibold text-slate-400">Earnings</p>
                            <p className="text-sm font-extrabold text-slate-900">₹{job.price}</p>
                          </div>
                          <div className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 group-hover:bg-teal-600 group-hover:text-white group-hover:border-teal-600 transition-all">
                            <FiChevronRight className="w-4 h-4" />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10 px-4 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                  <FiBriefcase className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700">No active jobs in queue</p>
                  <p className="text-xs text-slate-500 mt-0.5">New incoming booking alerts will appear above for instant dispatch.</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar Column (Performance & Operations) */}
          <div className="space-y-3 sm:space-y-6">
            {/* Performance Overview Widget */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-3.5 sm:p-6 space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">Performance Metrics</h2>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tierBadge.color}`}>
                  {tierBadge.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* Rating Card */}
                <div className="bg-amber-50/60 border border-amber-200/70 rounded-2xl p-4 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <FiStar className="w-4 h-4 text-amber-500 fill-amber-500" />
                    <span className="text-xl font-black text-slate-900">
                      {stats.rating > 0 ? stats.rating.toFixed(1) : '0.0'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600">
                    {stats.totalReviews > 0 ? `Average Rating (${stats.totalReviews})` : 'Average Rating'}
                  </p>
                </div>

                {/* Completed Card */}
                <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-4 text-center">
                  <p className="text-xl font-black text-slate-900 mb-1">
                    {stats.completedJobs}
                  </p>
                  <p className="text-xs font-semibold text-slate-600">Total Fulfilled</p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Customer Satisfaction</span>
                  <span className={`font-bold ${customerSatisfaction.textColor}`}>
                    {customerSatisfaction.label}
                  </span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${customerSatisfaction.barColor}`}
                    style={{ width: `${customerSatisfaction.percentage}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Quick Operations Panel */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-3.5 sm:p-6 space-y-3 sm:space-y-4">
              <h2 className="text-sm font-extrabold text-slate-900">Quick Operations</h2>

              <div className="grid grid-cols-1 gap-2">
                {[
                  { title: 'Service Catalog & Skills', path: '/vendor/manage-services', icon: FiLayers },
                  { title: 'Earnings & Wallet', path: '/vendor/wallet', icon: FaWallet, count: `₹${Number(stats.totalEarnings || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
                  { title: 'Address & Service Hub', path: '/vendor/address-management', icon: FiMapPin },
                  { title: 'Customer Ratings', path: '/vendor/my-ratings', icon: FiStar },
                  { title: 'Vendor Settings', path: '/vendor/settings', icon: FiSettings },
                ].map((item, idx) => {
                  const IconComp = item.icon;
                  return (
                    <div
                      key={idx}
                      onClick={() => navigate(item.path)}
                      className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-slate-50/80 hover:bg-slate-100 border border-slate-200/60 cursor-pointer transition-all duration-200 group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-white border border-slate-200 text-teal-700 group-hover:scale-105 transition-transform">
                          <IconComp className="w-4 h-4" />
                        </div>
                        <span className="text-xs font-bold text-slate-800 group-hover:text-teal-700 transition-colors">
                          {item.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {item.count && (
                          <span className="text-[11px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                            {item.count}
                          </span>
                        )}
                        <FiChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Direct Partner Operations Summary Card */}
            <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-teal-50 text-teal-600 border border-teal-100">
                    <FiShield className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">Direct Partner Fulfillment</h3>
                    <p className="text-xs text-slate-500 font-medium">Verified Service Partner</p>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 mb-4 leading-relaxed">
                Accept bookings directly, verify arrival OTPs on customer doorstep, and receive instant payouts upon service completion.
              </p>
              <button
                onClick={() => navigate('/vendor/jobs')}
                className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
              >
                View Active Jobs
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
});

export default Dashboard;
