import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiLoader, FiFileText, FiMapPin, FiNavigation } from 'react-icons/fi';
import { adminBookingService } from '../../../../services/adminBookingService';
import { hasAnyPermission, getStoredAdmin } from '../../utils/permissionsConfig';

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (v) => String(v || '—').replace(/_/g, ' ');
const when = (d) => (d ? new Date(d).toLocaleString() : '—');

const Card = ({ title, children, right }) => (
  <section className="rounded-2xl border border-gray-100 bg-white p-4">
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">{title}</h2>
      {right}
    </div>
    {children}
  </section>
);

const Row = ({ k, v, strong, tone }) => (
  <div className={`flex items-start justify-between gap-4 py-1.5 text-sm ${strong ? 'border-t border-gray-100 pt-2 font-bold' : ''}`}>
    <span className="text-gray-500">{k}</span>
    <span className={`text-right ${tone || 'text-gray-900'} break-all`}>{v}</span>
  </div>
);

const Pill = ({ children, tone = 'bg-gray-100 text-gray-700' }) => (
  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${tone}`}>{children}</span>
);

const payTone = (s) => ({
  success: 'bg-green-100 text-green-700', collected_by_vendor: 'bg-green-100 text-green-700',
  pending: 'bg-yellow-100 text-yellow-800', failed: 'bg-red-100 text-red-700', refunded: 'bg-orange-100 text-orange-700'
}[s] || 'bg-gray-100 text-gray-700');

const BookingDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const canSeeMoney = hasAnyPermission(getStoredAdmin(), ['payments.view']);

  useEffect(() => {
    setData(null);
    adminBookingService.getBookingById(id)
      .then((r) => setData(r))
      .catch((e) => setError(e.response?.data?.message || e.message || 'Failed to load booking'));
  }, [id]);

  const back = (
    <button onClick={() => navigate('/admin/bookings')} className="flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-gray-900">
      <FiArrowLeft /> All bookings
    </button>
  );
  if (error) return <div className="space-y-4">{back}<p className="text-sm text-red-600">{error}</p></div>;
  if (!data) return <div className="flex items-center justify-center py-12 text-gray-500"><FiLoader className="mr-2 animate-spin" /> Loading…</div>;

  const b = data.data;
  const bill = data.vendorBill;
  const txns = data.transactions || [];
  const extras = b.extraCharges || [];
  const a = b.address || {};
  const user = b.userId || {};
  const vendor = b.vendorId || {};
  const cash = b.paymentStatus === 'collected_by_vendor' || b.cashCollected;

  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-gray-900">#{b.bookingNumber || b._id}</h1>
          <p className="text-xs text-gray-500">{b.serviceId?.title || b.services?.[0]?.title || 'Service'} · {b.categoryId?.title || ''}</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Pill tone="bg-blue-100 text-blue-700">{label(b.status)}</Pill>
          <Pill tone={payTone(b.paymentStatus)}>Payment: {label(b.paymentStatus)}</Pill>
          <button onClick={() => navigate(`/admin/bookings/tracking?orderId=${b._id}`)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50">
            <FiNavigation /> Live tracking
          </button>
          {b.invoiceNumber && (
            <button onClick={() => navigate(`/admin/bookings/${b._id}/invoice`)} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50">
              <FiFileText /> Tax invoice
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Customer">
          <Row k="Name" v={user.name || '—'} />
          <Row k="Phone" v={user.phone || '—'} />
          <Row k="Email" v={user.email || '—'} />
        </Card>
        <Card title="Assigned partner">
          {vendor._id ? (
            <>
              <Row k="Name" v={vendor.businessName || vendor.name} />
              <Row k="Phone" v={vendor.phone || '—'} />
              <div className="pt-2"><button onClick={() => navigate(`/admin/vendors/${vendor._id}`)} className="text-xs font-bold text-blue-600 hover:underline">Open partner profile →</button></div>
            </>
          ) : <p className="text-sm text-gray-500">No partner assigned yet</p>}
        </Card>
        <Card title="Service & schedule">
          <Row k="Scheduled" v={`${b.scheduledDate ? new Date(b.scheduledDate).toLocaleDateString() : '—'} ${b.scheduledTime || ''}`} />
          <Row k="Created" v={when(b.createdAt)} />
          <div className="flex items-start gap-2 pt-2 text-xs text-gray-600"><FiMapPin className="mt-0.5 shrink-0" />
            <span>{[a.addressLine1, a.addressLine2, a.city, a.state, a.pincode].filter(Boolean).join(', ')}</span>
          </div>
        </Card>

        {canSeeMoney && (
          <Card title="Payment summary">
            <Row k="Service price" v={inr(b.basePrice)} />
            {extras.map((x, i) => <Row key={i} k={`${x.name} × ${x.quantity}`} v={inr(x.total)} />)}
            {b.visitingCharges > 0 && <Row k="Visiting charges" v={inr(b.visitingCharges)} />}
            {b.tax > 0 && <Row k="Tax / GST" v={inr(b.tax)} />}
            {b.penalty > 0 && <Row k="Cancellation penalty" v={inr(b.penalty)} />}
            {b.couponDiscount > 0 && <Row k={`Coupon${b.couponCode ? ` (${b.couponCode})` : ''}`} v={`− ${inr(b.couponDiscount)}`} tone="text-green-600" />}
            {b.discount > 0 && b.discount !== b.couponDiscount && <Row k="Discount" v={`− ${inr(b.discount)}`} tone="text-green-600" />}
            <Row k="Total" v={inr(b.finalAmount)} strong />
            <div className="mt-3 border-t border-gray-100 pt-2">
              <Row k="Method" v={label(b.paymentMethod)} />
              <Row k="Status" v={label(b.paymentStatus)} />
              {cash && <Row k="Cash collected" v={`${inr(b.finalAmount)} by partner · ${when(b.cashCollectedAt)}`} />}
              {(b.razorpayPaymentId || b.paymentId) && <Row k="Payment ID" v={b.razorpayPaymentId || b.paymentId} />}
              {b.razorpayOrderId && <Row k="Gateway order" v={b.razorpayOrderId} />}
            </div>
          </Card>
        )}

        {canSeeMoney && (
          <Card title="Revenue split" right={bill && <Pill>{label(bill.status)}</Pill>}>
            {!bill ? <p className="text-sm text-gray-500">The final bill hasn't been generated yet.</p> : (
              <>
                <Row k="Service base" v={inr(bill.totalServiceBase)} />
                {bill.totalPartsBase > 0 && <Row k="Parts base" v={inr(bill.totalPartsBase)} />}
                {bill.visitingCharges > 0 && <Row k="Visiting charges" v={inr(bill.visitingCharges)} />}
                <Row k="GST" v={inr(bill.totalGST)} />
                <Row k="Bill total" v={inr(bill.grandTotal)} strong />
                <div className="mt-3 border-t border-gray-100 pt-2">
                  <Row k={`Partner earning (${bill.payoutConfig?.serviceSplitPercentage ?? 70}% service${bill.totalPartsBase > 0 ? ` / ${bill.payoutConfig?.partsSplitPercentage ?? 10}% parts` : ''})`} v={inr(bill.vendorTotalEarning)} tone="text-green-700" />
                  <Row k="Zippto revenue" v={inr(bill.companyRevenue)} tone="text-blue-700" />
                  {cash && (
                    <Row k="Cash collected − partner earning = partner owes Zippto" v={inr((b.finalAmount || 0) - (bill.vendorTotalEarning || 0))} strong tone="text-red-600" />
                  )}
                  {bill.paidAt && <Row k="Paid at" v={when(bill.paidAt)} />}
                </div>
              </>
            )}
          </Card>
        )}
      </div>

      {canSeeMoney && (
        <Card title="Ledger entries for this booking">
          {txns.length === 0 ? <p className="text-sm text-gray-500">No transactions recorded</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-[11px] uppercase text-gray-400">
                  <tr><th className="py-2 pr-4">Date</th><th className="pr-4">Type</th><th className="pr-4">Description</th><th className="pr-4">Method</th><th className="pr-4">Status</th><th className="text-right">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {txns.map((t) => (
                    <tr key={t._id}>
                      <td className="py-2 pr-4 text-xs text-gray-500 whitespace-nowrap">{when(t.createdAt)}</td>
                      <td className="pr-4 capitalize">{label(t.type)}</td>
                      <td className="pr-4 text-gray-600">{t.description}</td>
                      <td className="pr-4 capitalize">{label(t.paymentMethod)}</td>
                      <td className="pr-4 capitalize">{label(t.status)}</td>
                      <td className="text-right font-semibold">{inr(t.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};

export default BookingDetails;
