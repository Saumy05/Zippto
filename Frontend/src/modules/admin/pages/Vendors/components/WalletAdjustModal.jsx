import React, { useState, useEffect, useRef } from 'react';
import { FiX, FiLoader } from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import adminVendorService from '../../../../../services/adminVendorService';

const KINDS = [
  { value: 'incentive', label: 'Incentive', credit: true },
  { value: 'bonus', label: 'Bonus', credit: true },
  { value: 'adjustment_credit', label: 'Wallet credit (correction)', credit: true },
  { value: 'adjustment_debit', label: 'Wallet debit (correction)', credit: false },
  { value: 'penalty', label: 'Penalty', credit: false }
];

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

const WalletAdjustModal = ({ vendor, onClose, onDone }) => {
  const [kind, setKind] = useState('incentive');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  // one key per opened form: a double click or retry can never apply the same adjustment twice
  const keyRef = useRef(newKey());

  const cfg = KINDS.find((k) => k.value === kind);
  const earnings = vendor.wallet?.earnings || 0;
  const value = Number(amount) || 0;
  const toDues = cfg.credit ? 0 : Math.max(0, value - earnings);

  useEffect(() => {
    adminVendorService.getWalletAdjustments(vendor._id, { limit: 5 })
      .then((r) => r.success && setHistory(r.data))
      .catch(() => {});
  }, [vendor._id]);

  const submit = async (e) => {
    e.preventDefault();
    if (!(value > 0)) return toast.error('Enter an amount greater than 0');
    if (reason.trim().length < 5) return toast.error('Please add a reason (at least 5 characters)');
    try {
      setSaving(true);
      const res = await adminVendorService.adjustVendorWallet(vendor._id, {
        kind, amount: value, reason: reason.trim(), bookingId: bookingId.trim() || undefined, idempotencyKey: keyRef.current
      });
      if (res.success) {
        toast.success(res.message || 'Wallet updated');
        onDone?.();
        onClose();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update wallet');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-base font-bold text-gray-900">Wallet adjustment</h3>
            <p className="text-xs text-gray-500">{vendor.businessName || vendor.name} · Earnings {inr(earnings)} · Dues {inr(vendor.wallet?.dues)}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600"><FiX /></button>
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600">Type</label>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm">
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600">Amount (₹)</label>
          <input type="number" min="1" max="50000" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" placeholder="e.g. 500" />
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600">Reason (shown to the vendor)</label>
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300}
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" placeholder="e.g. 10 jobs completed this week" />
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600">Booking ID (optional)</label>
          <input value={bookingId} onChange={(e) => setBookingId(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>

        {value > 0 && (
          <div className={`rounded-lg px-3 py-2 text-xs ${cfg.credit ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
            {cfg.credit
              ? `Earnings ${inr(earnings)} → ${inr(earnings + value)} (vendor can withdraw this)`
              : `Earnings ${inr(earnings)} → ${inr(Math.max(0, earnings - value))}${toDues > 0 ? `, and ${inr(toDues)} is added to dues` : ''}`}
          </div>
        )}

        {history.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1">Recent adjustments</p>
            <ul className="space-y-1">
              {history.map((h) => (
                <li key={h._id} className="flex justify-between text-xs text-gray-600">
                  <span className="truncate pr-2">{h.description}</span>
                  <span className={h.metadata?.direction === 'credit' ? 'text-green-600' : 'text-red-600'}>
                    {h.metadata?.direction === 'credit' ? '+' : '−'}{inr(h.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-200 py-2 text-sm font-semibold text-gray-600">Cancel</button>
          <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white disabled:opacity-60 flex items-center justify-center gap-2">
            {saving && <FiLoader className="animate-spin" />} Confirm
          </button>
        </div>
      </form>
    </div>
  );
};

export default WalletAdjustModal;
