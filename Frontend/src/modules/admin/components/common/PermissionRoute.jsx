import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { getStoredAdmin, hasAnyPermission, refreshAdminPermissions } from '../../utils/permissionsConfig';

/**
 * Lets an admin open a page only when they have at least one of `anyOf`. Super admins always pass.
 * This only keeps people out of pages: the server checks the same keys on every request.
 */
// Landing pages in menu order: where to send an admin who opened something they may not use
const LANDING = [
  ['dashboard.view', '/admin/dashboard'], ['bookings.view', '/admin/bookings'], ['users.view', '/admin/users'],
  ['vendors.view', '/admin/vendors'], ['catalog.view', '/admin/user-categories'], ['tickets.view', '/admin/tickets'],
  ['coupons.view', '/admin/coupons'], ['cms.view', '/admin/cms'], ['settlements.view', '/admin/settlements'],
  ['payments.view', '/admin/payments'], ['reports.view', '/admin/reports'], ['plans.view', '/admin/plans'], ['reviews.view', '/admin/reviews']
];

const PermissionRoute = ({ anyOf = [], superOnly = false, children }) => {
  const [admin, setAdmin] = useState(getStoredAdmin);
  const allowed = superOnly ? admin?.role === 'super_admin' : hasAnyPermission(admin, anyOf);

  // The stored login can be stale (permissions changed since): refresh once before deciding to bounce
  useEffect(() => {
    let alive = true;
    refreshAdminPermissions().then((fresh) => { if (alive && fresh) setAdmin(fresh); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!allowed) toast.error('Your role does not have access to that page.', { id: 'no-admin-access' });
  }, [allowed]);

  if (allowed) return children;
  // Never redirect to the page being refused (would loop): pick the first page this admin can use, else settings/profile
  const landing = LANDING.find(([key]) => hasAnyPermission(admin, [key]));
  return <Navigate to={landing ? landing[1] : '/admin/settings/profile'} replace />;
};

export default PermissionRoute;
