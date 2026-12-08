import React, { useState, useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiArrowUpRight, FiArrowDownLeft, FiArrowRight, FiCheckCircle, FiAlertCircle, FiSend, FiX, FiPercent, FiGift, FiRepeat, FiDownload, FiShield } from 'react-icons/fi';
import { vendorTheme as themeColors } from '../../../../theme';
import Header from '../../components/layout/Header';
import LogoLoader from '../../../../components/common/LogoLoader';
import vendorWalletService from '../../../../services/vendorWalletService';
import { toast } from 'react-hot-toast';

// Last wallet data, kept across tab switches so revisiting shows it instantly while refreshing quietly.
// Keyed by vendor so another account never sees the previous one's balance.
let walletCache = null; // { vendorKey, wallet, transactions }
const currentVendorKey = () => {
  try {
    const v = JSON.parse(localStorage.getItem('vendorData') || '{}');
    return String(v._id || v.id || '');
  } catch (e) {
    return '';
  }
};
const readWalletCache = () => (walletCache && walletCache.vendorKey === currentVendorKey() ? walletCache : null);


const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// sign: +1 money in your favour, -1 money out / owed to Zippto
const TONES = {
  green: 'bg-emerald-50 text-emerald-600',
  red: 'bg-rose-50 text-rose-600',
  blue: 'bg-sky-50 text-sky-600',
  amber: 'bg-amber-50 text-amber-600',
  gray: 'bg-gray-100 text-gray-500'
};
// Earnings used to clear cash owed: nothing was paid in or out, so it carries no + / − sign
const OFFSET_META = { label: 'Adjusted against earnings', hint: 'Your earnings were used to clear cash you owed Zippto', Icon: FiRepeat, tone: 'blue', sign: 0 };
const TXN_META = {
  cash_collected: { label: 'Cash collected', hint: 'Added to what you owe Zippto', Icon: FiArrowDownLeft, tone: 'red', sign: -1 },
  earnings_credit: { label: 'Earnings', hint: 'Your share of the job', Icon: FiArrowUpRight, tone: 'green', sign: 1 },
  settlement: { label: 'Paid to Zippto', hint: 'Reduces what you owe', Icon: FiSend, tone: 'blue', sign: -1 },
  withdrawal: { label: 'Withdrawal', hint: 'Paid out to your bank', Icon: FiDownload, tone: 'blue', sign: -1 },
  tds_deduction: { label: 'TDS deducted', Icon: FiPercent, tone: 'amber', sign: -1 },
  commission: { label: 'Commission', Icon: FiPercent, tone: 'amber', sign: -1 },
  platform_fee: { label: 'Platform charge', Icon: FiShield, tone: 'amber', sign: -1 },
  incentive: { label: 'Incentive', Icon: FiGift, tone: 'green', sign: 1 },
  bonus: { label: 'Bonus', Icon: FiGift, tone: 'green', sign: 1 },
  referral_bonus: { label: 'Referral bonus', Icon: FiGift, tone: 'green', sign: 1 },
  adjustment_credit: { label: 'Wallet credit', Icon: FiArrowUpRight, tone: 'green', sign: 1 },
  adjustment_debit: { label: 'Wallet debit', Icon: FiArrowDownLeft, tone: 'red', sign: -1 },
  penalty: { label: 'Penalty', Icon: FiAlertCircle, tone: 'red', sign: -1 }
};

const Wallet = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(() => !readWalletCache());
  const [wallet, setWallet] = useState(() => readWalletCache()?.wallet || {
    balance: 0,
    dues: 0,
    earnings: 0,
    amountDue: 0,
    totalCashCollected: 0,
    totalSettled: 0,
    totalWithdrawn: 0,
    pendingSettlements: 0,
    cashLimit: 10000
  });
  const [transactions, setTransactions] = useState(() => readWalletCache()?.transactions || []);
  const [filter, setFilter] = useState('all');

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
    // Cached data is already on screen: refresh without the full-screen loader
    loadWalletData(!readWalletCache());
  }, []);

  const loadWalletData = async (showSpinner = true) => {
    try {
      if (showSpinner) setLoading(true);
      const [walletRes, txnRes] = await Promise.all([
        vendorWalletService.getWallet(),
        vendorWalletService.getTransactions({ limit: 50 })
      ]);

      if (walletRes.success) {
        setWallet(walletRes.data);
      }

      if (txnRes.success) {
        setTransactions(txnRes.data || []);
      }

      if (walletRes.success && txnRes.success) {
        walletCache = { vendorKey: currentVendorKey(), wallet: walletRes.data, transactions: txnRes.data || [] };
      }
    } catch (error) {
      console.error('Error loading wallet:', error);
      toast.error('Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  };

  const filteredTransactions = transactions.filter(txn => {
    if (filter === 'all') return true;
    return txn.type === filter;
  });

  const getMeta = (txn) => (txn.metadata?.type === 'earnings_offset' ? OFFSET_META : TXN_META[txn.type]) || { label: String(txn.type || 'Transaction').replace(/_/g, ' '), Icon: FiRepeat, tone: 'gray', sign: txn.metadata?.direction === 'credit' ? 1 : -1 };

  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  if (loading) {
    return <LogoLoader />;
  }

  const earnings = Number(wallet.earnings) || 0;
  const dues = Number(wallet.dues) || 0;
  const netOwed = Math.round((dues - earnings) * 100) / 100; // > 0: you owe Zippto, < 0: Zippto owes you
  const withdrawable = Math.max(0, earnings - dues);
  const cashLimit = wallet.cashLimit || 10000;
  const limitUsed = Math.max(0, netOwed) / cashLimit;

  return (
    <div className="min-h-screen pb-24" style={{ background: themeColors.backgroundGradient }}>
      <Header title="Wallet & Ledger" />

      <main className="px-4 py-4 space-y-4">
        {/* Where you stand: one number, then how it is made up */}
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-medium text-gray-500">
            {netOwed > 0 ? 'You need to pay Zippto' : netOwed < 0 ? 'Zippto owes you' : 'You are all settled'}
          </p>
          <p className={`mt-0.5 text-3xl font-bold tracking-tight tabular-nums ${netOwed > 0 ? 'text-rose-600' : netOwed < 0 ? 'text-emerald-600' : 'text-gray-900'}`}>
            {inr(Math.abs(netOwed))}
          </p>

          {/* One plain sentence; the breakdown only appears when both sides exist and the number is a difference */}
          {dues > 0 && earnings > 0 ? (
            <dl className="mt-4 divide-y divide-gray-100 border-t border-gray-100 text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-gray-500">Cash you collected from customers</dt>
                <dd className="font-semibold text-gray-900 tabular-nums">{inr(dues)}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-gray-500">Minus your earnings from jobs</dt>
                <dd className="font-semibold text-gray-900 tabular-nums">− {inr(earnings)}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-xs text-gray-500">
              {netOwed > 0
                ? 'Cash you collected from customers that is yet to be handed over to Zippto.'
                : withdrawable > 0
                  ? 'Your earnings from completed jobs. You can withdraw this to your bank.'
                  : ''}
            </p>
          )}

          <div className="mt-3 space-y-2">
            {netOwed > 0 && (
              <button
                onClick={() => navigate('/vendor/wallet/settle')}
                className="w-full rounded-xl bg-gray-900 py-3 text-sm font-semibold text-white active:scale-[0.99] transition-transform"
              >
                Pay {inr(netOwed)} via UPI / Card / Bank
              </button>
            )}
            {withdrawable > 0 && (
              <button
                onClick={() => navigate('/vendor/wallet/withdraw')}
                className="w-full rounded-xl bg-gray-900 py-3 text-sm font-semibold text-white active:scale-[0.99] transition-transform"
              >
                Withdraw {inr(withdrawable)}
              </button>
            )}
            {netOwed <= 0 && withdrawable <= 0 && (
              <p className="flex items-center gap-2 text-sm text-gray-500"><FiCheckCircle className="text-emerald-600" /> Nothing pending right now</p>
            )}
          </div>
        </section>

        {wallet.isBlocked && (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-start gap-3">
              <FiX className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <p className="text-sm font-semibold text-rose-800">Account blocked</p>
                <p className="mt-0.5 text-sm text-rose-700">{wallet.blockReason || 'Your account is blocked because of pending dues.'}</p>
                <button onClick={() => navigate('/vendor/wallet/settle')} className="mt-2 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white">
                  Pay now to unblock
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Lifetime totals */}
        <section className="grid grid-cols-3 gap-2">
          {[
            ['Cash collected', wallet.totalCashCollected],
            ['Cleared so far', wallet.totalSettled],
            ['Withdrawn', wallet.totalWithdrawn]
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
              <p className="text-[11px] text-gray-500">{label}</p>
              <p className="mt-0.5 text-sm font-semibold text-gray-900 tabular-nums">{inr(value)}</p>
            </div>
          ))}
        </section>

        {/* Cash limit: measured on what you owe after earnings, which is what the account block uses */}
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-sm">
            <p className="font-medium text-gray-800">Cash holding limit</p>
            <p className="text-xs text-gray-500 tabular-nums">{inr(Math.max(0, netOwed))} of {inr(cashLimit)}</p>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${limitUsed > 0.8 ? 'bg-rose-500' : 'bg-gray-800'}`}
              style={{ width: `${Math.min(100, limitUsed * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-gray-400">Your account is paused if what you owe Zippto goes above {inr(cashLimit)}.</p>
        </section>

        {/* Ledger */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">Transactions</h3>
            <button onClick={() => navigate('/vendor/wallet/settlements')} className="flex items-center gap-1 text-xs font-medium text-gray-500">
              Settlement history <FiArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-hide">
            {[
              { id: 'all', label: 'All' },
              { id: 'cash_collected', label: 'Cash' },
              { id: 'earnings_credit', label: 'Earnings' },
              { id: 'settlement', label: 'Settlements' },
              { id: 'withdrawal', label: 'Withdrawals' },
              { id: 'tds_deduction', label: 'TDS' },
              { id: 'platform_fee', label: 'Fees' }
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${filter === f.id ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-600'}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm">
              <p className="text-sm font-medium text-gray-700">No transactions yet</p>
              <p className="mt-1 text-xs text-gray-500">Earnings and payments will show up here</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
              {filteredTransactions.map((txn) => {
                const m = getMeta(txn);
                const Icon = m.Icon;
                return (
                  <li key={txn._id} className="flex items-center gap-3 px-3.5 py-3">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${TONES[m.tone]}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{m.label}</p>
                      <p className="truncate text-xs text-gray-500">{m.hint || txn.description}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        {formatDate(txn.createdAt)}
                        {txn.status && txn.status !== 'completed' && <span className="ml-1.5 capitalize text-amber-600">· {txn.status}</span>}
                      </p>
                    </div>
                    <p className={`shrink-0 text-sm font-semibold tabular-nums ${m.sign > 0 ? 'text-emerald-600' : m.sign < 0 ? 'text-gray-900' : 'text-gray-500'}`}>
                      {m.sign > 0 ? '+' : m.sign < 0 ? '−' : ''}{inr(Math.abs(txn.amount))}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

    </div>
  );
};

export default Wallet;
