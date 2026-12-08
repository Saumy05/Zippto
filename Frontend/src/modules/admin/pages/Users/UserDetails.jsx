import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { FiArrowLeft, FiLoader, FiSave } from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import { adminUserService } from '../../../../services/adminUserService';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'wallet', label: 'Wallet' },
  { id: 'edit', label: 'Edit' }
];

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
const fmt = (d) => (d ? new Date(d).toLocaleString() : '—');

const Field = ({ label, children }) => (
  <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
    <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">{label}</div>
    <div className="text-sm font-semibold text-gray-900 break-words">{children}</div>
  </div>
);

const Input = ({ label, ...props }) => (
  <label className="block">
    <span className="text-xs font-semibold text-gray-600">{label}</span>
    <input {...props} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
  </label>
);

const addressText = (a) => (a?.addressLine1
  ? [a.addressLine1, a.addressLine2, a.city, a.state, a.pincode].filter(Boolean).join(', ')
  : 'No saved address recorded');

const OverviewTab = ({ user, stats }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
    <Field label="Phone number"><span className="font-mono">{user.phone}</span></Field>
    <Field label="Email address">{user.email || 'N/A'}</Field>
    <Field label="Account status">
      <span className={user.isActive ? 'text-green-600' : 'text-red-600'}>
        {user.isActive ? '● Active (Login Enabled)' : '○ Blocked (Login Disabled)'}
      </span>
    </Field>
    <Field label="Wallet balance"><span className="text-emerald-600">{inr(user.wallet?.balance)}</span></Field>
    <Field label="Total bookings">{stats?.totalBookings || 0}</Field>
    <Field label="Completed / total spent">{stats?.completedBookings || 0} · {inr(stats?.totalSpent)}</Field>
    <div className="sm:col-span-2"><Field label="Registered">{fmt(user.createdAt)}</Field></div>
    <div className="sm:col-span-2"><Field label="Saved address">{addressText(user.addresses?.[0])}</Field></div>
  </div>
);

const BookingsTab = ({ id }) => {
  const [rows, setRows] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  useEffect(() => {
    setRows(null);
    adminUserService.getUserBookings(id, { page, limit: 10 })
      .then((r) => { setRows(r.data || []); setPages(r.pagination?.pages || 1); })
      .catch((e) => { toast.error(e.message || 'Failed to load bookings'); setRows([]); });
  }, [id, page]);

  if (!rows) return <Loading />;
  if (!rows.length) return <p className="py-10 text-center text-sm text-gray-500">No bookings yet</p>;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] uppercase text-gray-400">
            <tr><th className="py-2 pr-4">Booking</th><th className="pr-4">Service</th><th className="pr-4">Vendor</th><th className="pr-4">Status</th><th className="pr-4">Amount</th><th>Date</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((b) => (
              <tr key={b._id}>
                <td className="py-2 pr-4 font-mono text-xs">{b.bookingNumber || b._id.slice(-6)}</td>
                <td className="pr-4">{b.serviceId?.title || '—'}</td>
                <td className="pr-4">{b.vendorId?.businessName || b.vendorId?.name || '—'}</td>
                <td className="pr-4 capitalize">{String(b.status || '').replace(/_/g, ' ')}</td>
                <td className="pr-4">{inr(b.finalAmount)}</td>
                <td className="text-xs text-gray-500">{new Date(b.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border px-3 py-1.5 font-bold disabled:opacity-50">Prev</button>
          <span>{page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border px-3 py-1.5 font-bold disabled:opacity-50">Next</button>
        </div>
      )}
    </div>
  );
};

const WalletTab = ({ id }) => {
  const [data, setData] = useState(null);
  useEffect(() => {
    adminUserService.getUserWalletTransactions(id)
      .then((r) => setData(r.data))
      .catch((e) => { toast.error(e.message || 'Failed to load wallet'); setData({ balance: 0, transactions: [] }); });
  }, [id]);
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <Field label="Balance"><span className="text-emerald-600">{inr(data.balance)}</span></Field>
      <p className="text-xs font-bold uppercase text-gray-400">Paid from wallet</p>
      {data.transactions.length === 0 ? (
        <p className="text-sm text-gray-500">No wallet payments yet</p>
      ) : (
        <ul className="divide-y divide-gray-100 text-sm">
          {data.transactions.map((t) => (
            <li key={t._id} className="flex justify-between py-2">
              <span>{t.bookingNumber || t._id.slice(-6)} <span className="text-xs text-gray-400">· {new Date(t.createdAt).toLocaleDateString()}</span></span>
              <span className="font-semibold text-red-600">−{inr(t.finalAmount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const EditTab = ({ user, onSaved }) => {
  const a = user.addresses?.[0] || {};
  const [f, setF] = useState({
    name: user.name || '', phone: user.phone || '', email: user.email || '', password: '', isActive: user.isActive !== false,
    addressLine1: a.addressLine1 || '', addressLine2: a.addressLine2 || '', city: a.city || '', state: a.state || '', pincode: a.pincode || '', landmark: a.landmark || ''
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    if (!f.name.trim() || !f.phone.trim()) return toast.error('Name and phone are required.');
    const payload = {
      name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim(), isActive: f.isActive,
      addresses: f.addressLine1.trim() ? [{
        type: 'home', addressLine1: f.addressLine1.trim(), addressLine2: f.addressLine2.trim(), city: f.city.trim(),
        state: f.state.trim(), pincode: f.pincode.trim(), landmark: f.landmark.trim(), isDefault: true
      }] : (user.addresses || [])
    };
    if (f.password.trim().length >= 6) payload.password = f.password.trim();
    try {
      setSaving(true);
      const r = await adminUserService.updateUser(user._id, payload);
      if (r.success) { toast.success('Customer updated'); onSaved(); }
    } catch (err) {
      toast.error(err.message || 'Failed to update customer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4 max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Name" value={f.name} onChange={set('name')} />
        <Input label="Phone" value={f.phone} onChange={set('phone')} />
        <Input label="Email" type="email" value={f.email} onChange={set('email')} />
        <Input label="New password (optional)" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" />
        <div className="sm:col-span-2"><Input label="Address line 1" value={f.addressLine1} onChange={set('addressLine1')} /></div>
        <div className="sm:col-span-2"><Input label="Address line 2" value={f.addressLine2} onChange={set('addressLine2')} /></div>
        <Input label="City" value={f.city} onChange={set('city')} />
        <Input label="State" value={f.state} onChange={set('state')} />
        <Input label="Pincode" value={f.pincode} onChange={set('pincode')} />
        <Input label="Landmark" value={f.landmark} onChange={set('landmark')} />
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
        <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />
        Account active (login enabled)
      </label>
      <button disabled={saving} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {saving ? <FiLoader className="animate-spin" /> : <FiSave />} Save changes
      </button>
    </form>
  );
};

const Loading = () => (
  <div className="flex items-center justify-center py-12 text-gray-500"><FiLoader className="mr-2 animate-spin" /> Loading…</div>
);

const UserDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'overview';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    adminUserService.getUserDetails(id)
      .then((r) => { setData(r.data); setError(''); })
      .catch((e) => setError(e.message || 'Failed to load customer'));
  }, [id]);
  useEffect(() => { setData(null); load(); }, [load]);

  const back = (
    <button onClick={() => navigate('/admin/users/all')} className="flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-gray-900">
      <FiArrowLeft /> All customers
    </button>
  );

  if (error) return <div className="space-y-4">{back}<p className="text-sm text-red-600">{error}</p></div>;
  if (!data) return <Loading />;
  const { user, stats } = data;

  return (
    <div className="space-y-5">
      {back}
      <div className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-lg font-black text-blue-700">
          {(user.name || 'U')[0].toUpperCase()}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-gray-900">{user.name}</h1>
          <p className="font-mono text-xs text-gray-500">ID: {user._id}</p>
        </div>
        <span className={`ml-auto rounded-full px-2 py-1 text-[10px] font-bold uppercase ${user.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {user.isActive ? 'Active' : 'Blocked'}
        </span>
      </div>

      <div className="flex gap-1.5 overflow-x-auto border-b border-gray-200 pb-2">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}
            className={`whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold ${tab === t.id ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white p-4">
        {tab === 'overview' && <OverviewTab user={user} stats={stats} />}
        {tab === 'bookings' && <BookingsTab id={id} />}
        {tab === 'wallet' && <WalletTab id={id} />}
        {tab === 'edit' && <EditTab user={user} onSaved={load} />}
      </div>
    </div>
  );
};

export default UserDetails;
