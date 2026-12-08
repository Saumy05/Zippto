import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { FiArrowLeft, FiLoader, FiDownload, FiEdit2, FiCheck, FiX } from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import adminVendorService from '../../../../services/adminVendorService';
import DocPreview from './components/DocPreview';
import WalletAdjustModal from './components/WalletAdjustModal';
import { hasAnyPermission, getStoredAdmin } from '../../utils/permissionsConfig';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'payments', label: 'Payments' }
];

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;

const getStatusBadge = (status) => {
  const styles = {
    pending: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    approved: 'bg-green-100 text-green-800 border-green-300',
    rejected: 'bg-red-100 text-red-800 border-red-300',
    suspended: 'bg-orange-100 text-orange-800 border-orange-300'
  };
  return (
    <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${styles[status] || styles.pending}`}>
      {(status || 'pending').charAt(0).toUpperCase() + (status || 'pending').slice(1)}
    </span>
  );
};

const Loading = () => (
  <div className="flex items-center justify-center py-12 text-gray-500"><FiLoader className="mr-2 animate-spin" /> Loading…</div>
);

const Stat = ({ label, value, tone = 'text-gray-900' }) => (
  <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
    <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">{label}</div>
    <div className={`text-sm font-bold ${tone}`}>{value}</div>
  </div>
);

const OverviewTab = ({ vendor }) => (
  <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Business name, service categories and address are not collected at registration -
            they only appear once the vendor has filled them in from their profile */}
        {vendor.businessName && (
          <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Business Name</label>
            <div className="text-sm font-semibold text-gray-900">{vendor.businessName}</div>
          </div>
        )}
        <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
          <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Owner Name</label>
          <div className="text-sm font-semibold text-gray-900">{vendor.name}</div>
        </div>
        <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
          <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Email</label>
          <div className="text-sm font-semibold text-gray-900">{vendor.email || 'N/A'}</div>
        </div>
        <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
          <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Phone</label>
          <div className="text-sm font-semibold text-gray-900 font-mono">{vendor.phone}</div>
        </div>
        {(Array.isArray(vendor.service) ? vendor.service.length > 0 : !!vendor.service) && (
          <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100 sm:col-span-2">
            <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Service Categories</label>
            <div className="text-sm font-semibold text-blue-600">
              {Array.isArray(vendor.service) ? vendor.service.join(', ') : vendor.service}
            </div>
          </div>
        )}
        <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
          <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Approval Status</label>
          <div className="mt-1">{getStatusBadge(vendor.approvalStatus)}</div>
        </div>
        <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
          <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Login Status</label>
          <div className={`text-sm font-bold mt-1 ${vendor.isActive ? 'text-green-600' : 'text-red-600'}`}>
            {vendor.isActive ? '● Active (Login Enabled)' : '○ Inactive (Login Disabled)'}
          </div>
        </div>
        {(() => {
          const addressText = vendor.address?.fullAddress ||
            `${vendor.address?.addressLine1 || ''} ${vendor.address?.city || ''} ${vendor.address?.state || ''} ${vendor.address?.pincode || ''}`.trim();
          return addressText ? (
            <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100 sm:col-span-2">
              <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Address</label>
              <div className="text-xs font-medium text-gray-700">{addressText}</div>
            </div>
          ) : null;
        })()}
      </div>

      <div>
        <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">KYC Documents</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {vendor.documents?.aadhar && (
            <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
              <label className="block text-xs font-bold text-gray-600 mb-2">Aadhar Front</label>
              <DocPreview url={vendor.documents.aadhar} alt="Aadhar Front" />
              <a
                href={vendor.documents.aadhar}
                download
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-bold"
              >
                <FiDownload className="w-3.5 h-3.5" />
                Download
              </a>
            </div>
          )}
          {vendor.documents?.aadharBack && (
            <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
              <label className="block text-xs font-bold text-gray-600 mb-2">Aadhar Back</label>
              <DocPreview url={vendor.documents.aadharBack} alt="Aadhar Back" />
              <a
                href={vendor.documents.aadharBack}
                download
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-bold"
              >
                <FiDownload className="w-3.5 h-3.5" />
                Download
              </a>
            </div>
          )}
          {vendor.documents?.pan && (
            <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
              <label className="block text-xs font-bold text-gray-600 mb-2">PAN Card</label>
              <DocPreview url={vendor.documents.pan} alt="PAN" />
              <a
                href={vendor.documents.pan}
                download
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-bold"
              >
                <FiDownload className="w-3.5 h-3.5" />
                Download
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Experience Details Panel */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Work Experience</label>
          {(vendor.experience?.yearsOfExperience || vendor.experience?.certificate || vendor.experience?.description) ? (
            <span className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-amber-100 text-amber-700 rounded-full border border-amber-200">Provided</span>
          ) : (
            <span className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-gray-100 text-gray-500 rounded-full border border-gray-200">Not Provided</span>
          )}
        </div>

        {(vendor.experience?.yearsOfExperience || vendor.experience?.certificate || vendor.experience?.description) ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Years of Experience */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-100">
                <label className="block text-[11px] font-bold text-amber-600 uppercase tracking-wider mb-1">Years of Experience</label>
                <div className="text-sm font-bold text-gray-900">
                  {vendor.experience?.yearsOfExperience || <span className="text-gray-400 font-normal italic">Not specified</span>}
                </div>
              </div>

              {/* Certificate */}
              {vendor.experience?.certificate ? (
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
                  <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">Trade / ITI Certificate</label>
                  <DocPreview url={vendor.experience.certificate} alt="Experience Certificate" heightClass="h-32" />
                  <a
                    href={vendor.experience.certificate}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-bold"
                  >
                    <FiDownload className="w-3.5 h-3.5" />
                    Download Certificate
                  </a>
                </div>
              ) : (
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-center justify-center">
                  <span className="text-xs text-gray-400 italic">No certificate uploaded</span>
                </div>
              )}
            </div>

            {/* Description */}
            {vendor.experience?.description && (
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
                <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1">Experience Description</label>
                <p className="text-sm text-gray-700 leading-relaxed">{vendor.experience.description}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 bg-gray-50 rounded-xl border border-dashed border-gray-200 text-center">
            <p className="text-xs text-gray-400 italic">This vendor did not provide work experience details during signup.</p>
          </div>
        )}
      </div>
  </div>
);

const BookingsTab = ({ id }) => {
  const [rows, setRows] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  useEffect(() => {
    setRows(null);
    adminVendorService.getVendorBookings(id, { page, limit: 10 })
      .then((r) => { setRows(r.data || []); setPages(r.pagination?.pages || 1); })
      .catch(() => { toast.error('Failed to load bookings'); setRows([]); });
  }, [id, page]);

  if (!rows) return <Loading />;
  if (!rows.length) return <p className="py-10 text-center text-sm text-gray-500">No bookings yet</p>;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] uppercase text-gray-400">
            <tr><th className="py-2 pr-4">Booking</th><th className="pr-4">Service</th><th className="pr-4">Customer</th><th className="pr-4">Status</th><th className="pr-4">Amount</th><th>Date</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((b) => (
              <tr key={b._id}>
                <td className="py-2 pr-4 font-mono text-xs">{b.bookingNumber || b._id.slice(-6)}</td>
                <td className="pr-4">{b.serviceId?.title || '—'}</td>
                <td className="pr-4">{b.userId?.name || '—'}</td>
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

const PaymentsTab = ({ vendor, stats, onChanged }) => {
  const [history, setHistory] = useState(null);
  const [adjusting, setAdjusting] = useState(false);
  const canAdjust = hasAnyPermission(getStoredAdmin(), ['vendors.wallet_adjust']);
  const w = vendor.wallet || {};

  const loadHistory = useCallback(() => {
    adminVendorService.getWalletAdjustments(vendor._id, { limit: 20 })
      .then((r) => setHistory(r.data || []))
      .catch(() => setHistory([]));
  }, [vendor._id]);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Earnings (payable)" value={inr(w.earnings)} tone="text-green-700" />
        <Stat label="Dues (owed to Zippto)" value={inr(w.dues)} tone="text-red-600" />
        <Stat label="Total withdrawn" value={inr(w.totalWithdrawn)} />
        <Stat label="Lifetime earnings" value={inr(stats?.totalEarnings)} />
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase text-gray-400">Incentives, bonuses &amp; adjustments</p>
        {canAdjust && (
          <button onClick={() => setAdjusting(true)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700">
            Add adjustment
          </button>
        )}
      </div>

      {!history ? <Loading /> : history.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">No adjustments yet</p>
      ) : (
        <ul className="divide-y divide-gray-100 text-sm">
          {history.map((h) => (
            <li key={h._id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="truncate">{h.description}</div>
                <div className="text-xs text-gray-400">{new Date(h.createdAt).toLocaleString()} · by {h.metadata?.adminName || 'admin'}</div>
              </div>
              <span className={`font-semibold ${h.metadata?.direction === 'credit' ? 'text-green-600' : 'text-red-600'}`}>
                {h.metadata?.direction === 'credit' ? '+' : '−'}{inr(h.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {adjusting && (
        <WalletAdjustModal vendor={vendor} onClose={() => setAdjusting(false)} onDone={() => { loadHistory(); onChanged(); }} />
      )}
    </div>
  );
};

const VendorDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'overview';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const canManage = hasAnyPermission(getStoredAdmin(), ['vendors.manage']);

  const load = useCallback(() => {
    adminVendorService.getVendorDetails(id)
      .then((r) => { setData(r.data); setError(''); })
      .catch((e) => setError(e.response?.data?.message || 'Failed to load vendor'));
  }, [id]);
  useEffect(() => { setData(null); load(); }, [load]);

  const decide = async (kind) => {
    try {
      const r = kind === 'approve' ? await adminVendorService.approveVendor(id) : await adminVendorService.rejectVendor(id);
      if (r.success) { toast.success(kind === 'approve' ? 'Vendor approved' : 'Vendor rejected'); load(); }
      else toast.error(r.message || 'Action failed');
    } catch (e) {
      toast.error(e.response?.data?.message || 'Action failed');
    }
  };

  const back = (
    <button onClick={() => navigate('/admin/vendors/all')} className="flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-gray-900">
      <FiArrowLeft /> All vendors
    </button>
  );
  if (error) return <div className="space-y-4">{back}<p className="text-sm text-red-600">{error}</p></div>;
  if (!data) return <Loading />;
  const { vendor, stats } = data;

  return (
    <div className="space-y-5">
      {back}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-lg font-black text-blue-700">
          {(vendor.name || 'V')[0].toUpperCase()}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-gray-900">{vendor.name}</h1>
          <p className="text-xs text-gray-500">{vendor.businessName || 'Individual Partner'}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {getStatusBadge(vendor.approvalStatus)}
          {canManage && (
            <button onClick={() => navigate(`/admin/vendors/all?edit=${vendor._id}`)}
              className="flex items-center gap-1.5 rounded-xl border border-amber-200/60 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-100">
              <FiEdit2 className="h-3.5 w-3.5" /> Edit Details
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Total bookings" value={stats?.totalBookings || 0} />
        <Stat label="Completed" value={stats?.completedBookings || 0} />
        <Stat label="Earnings" value={inr(stats?.totalEarnings)} tone="text-green-700" />
        <Stat label="Revenue" value={inr(stats?.totalRevenue)} />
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
        {tab === 'overview' && <OverviewTab vendor={vendor} />}
        {tab === 'bookings' && <BookingsTab id={vendor._id} />}
        {tab === 'payments' && <PaymentsTab vendor={vendor} stats={stats} onChanged={load} />}
      </div>

      {vendor.approvalStatus === 'pending' && canManage && (
        <div className="flex gap-3">
          <button onClick={() => decide('approve')} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 font-bold text-white hover:bg-green-700"><FiCheck /> Approve Vendor</button>
          <button onClick={() => decide('reject')} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 font-bold text-white hover:bg-red-700"><FiX /> Reject Vendor</button>
        </div>
      )}
    </div>
  );
};

export default VendorDetails;
