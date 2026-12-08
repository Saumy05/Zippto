import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from '../components/layout/AdminLayout';
import ProtectedRoute from '../../../components/auth/ProtectedRoute';
import PublicRoute from '../../../components/auth/PublicRoute';
import PermissionRoute from '../components/common/PermissionRoute';
import useAppNotifications from '../../../hooks/useAppNotifications.jsx';

// Login page (not lazy loaded for faster initial access)
import Login from '../pages/login';

// Lazy load admin pages for code splitting
const Dashboard = lazy(() => import('../pages/Dashboard'));
const Settings = lazy(() => import('../pages/Settings'));
const UserCategories = lazy(() => import('../pages/UserCategories'));
const Users = lazy(() => import('../pages/Users'));
const Vendors = lazy(() => import('../pages/Vendors'));
const Bookings = lazy(() => import('../pages/Bookings'));
const BookingTracking = lazy(() => import('../pages/Bookings/Tracking'));
const BookingDetails = lazy(() => import('../pages/Bookings/BookingDetails'));
const Payments = lazy(() => import('../pages/Payments'));
const Reports = lazy(() => import('../pages/Reports'));
const Notifications = lazy(() => import('../pages/Notifications'));

const Plans = lazy(() => import('../pages/Plans/Plans'));
const Settlements = lazy(() => import('../pages/Settlements'));
const Reviews = lazy(() => import('../pages/Reviews'));
const Integrations = lazy(() => import('../pages/Integrations'));
const AdminInvoicePage = lazy(() => import('../pages/Bookings/InvoicePage'));
const Coupons = lazy(() => import('../pages/Coupons'));
const Tickets = lazy(() => import('../pages/Tickets'));
const CMS = lazy(() => import('../pages/CMS'));
const Roles = lazy(() => import('../pages/Roles'));
const CustomizationSettings = lazy(() => import('../pages/CustomizationSettings'));

// Loading fallback component
import LogoLoader from '../../../components/common/LogoLoader';

const LoadingFallback = () => (
  <LogoLoader />
);

const AdminRoutes = () => {
  // Enable global notifications for admin
  // Global notifications are now handled by SocketProvider at App level
  // useAppNotifications('admin');

  return (
    <Suspense fallback={<LoadingFallback />}>
      <Routes>
        {/* Login route - outside of layout (public) */}
        <Route path="/login" element={<PublicRoute userType="admin"><Login /></PublicRoute>} />

        {/* Protected routes - inside layout */}
        <Route path="/" element={
          <ProtectedRoute userType="admin">
            <AdminLayout />
          </ProtectedRoute>
        }>
          <Route index element={<PermissionRoute anyOf={["dashboard.view"]}><Navigate to="dashboard" replace /></PermissionRoute>} />
          <Route path="dashboard" element={<PermissionRoute anyOf={["dashboard.view"]}><Dashboard /></PermissionRoute>} />
          <Route path="users/*" element={<PermissionRoute anyOf={["users.view"]}><Users /></PermissionRoute>} />
          <Route path="vendors/*" element={<PermissionRoute anyOf={["vendors.view"]}><Vendors /></PermissionRoute>} />
          <Route path="bookings" element={<PermissionRoute anyOf={["bookings.view"]}><Bookings /></PermissionRoute>} />
          <Route path="bookings/:id/invoice" element={<AdminInvoicePage />} />
          <Route path="bookings/:id" element={<PermissionRoute anyOf={["bookings.view"]}><BookingDetails /></PermissionRoute>} />
          <Route path="bookings/tracking" element={<PermissionRoute anyOf={["bookings.view"]}><BookingTracking /></PermissionRoute>} />
          <Route path="bookings/notifications" element={<Navigate to="/admin/notifications" replace />} />
          <Route path="user-categories/*" element={<PermissionRoute anyOf={["catalog.view"]}><UserCategories /></PermissionRoute>} />
          <Route path="payments/*" element={<PermissionRoute anyOf={["payments.view"]}><Payments /></PermissionRoute>} />
          <Route path="reports/*" element={<PermissionRoute anyOf={["reports.view"]}><Reports /></PermissionRoute>} />
          <Route path="notifications/*" element={<Notifications />} />
          <Route path="plans" element={<PermissionRoute anyOf={["plans.view"]}><Plans /></PermissionRoute>} />
          <Route path="reviews" element={<PermissionRoute anyOf={["reviews.view"]}><Reviews /></PermissionRoute>} />
          <Route path="integrations" element={<Integrations />} />
          <Route path="coupons" element={<PermissionRoute anyOf={["coupons.view"]}><Coupons /></PermissionRoute>} />
          <Route path="tickets" element={<PermissionRoute anyOf={["tickets.view"]}><Tickets /></PermissionRoute>} />
          <Route path="cms" element={<PermissionRoute anyOf={["cms.view"]}><CMS /></PermissionRoute>} />
          <Route path="settlements/*" element={<PermissionRoute anyOf={["settlements.view"]}><Settlements /></PermissionRoute>} />
          <Route path="roles" element={<PermissionRoute superOnly><Roles /></PermissionRoute>} />
          <Route path="settings/*" element={<Settings />} />
          <Route path="customization-settings" element={<CustomizationSettings />} />
          <Route path="customization" element={<CustomizationSettings />} />
        </Route>
      </Routes>
    </Suspense>
  );
};

export default AdminRoutes;

