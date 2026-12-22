import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcCommissionFromPerThousand,
  checkInsufficientBalance,
  computeActiveDueTotals,
  computeDailySummary,
  computeLiveBalances,
  computeNoteBreakdownTotal,
  filterTransactions,
  formatPercentFromPerThousand,
  generateWhatsAppSummaryText,
  getAgentCommissionPerThousand,
  getDueRemainingAmount,
  getDueTypeBadgeLabel,
  isB2BDueRecord,
  isCashPaymentSource,
  isCashWalletEntity,
  isDueActive,
  perThousandToRate,
  rateToPerThousand,
  resolveDueRecordMeta,
  resolveSourceMeta,
  resolveWalletAgentCompanyName,
  sortDuesPendingFirst,
} from './ledger';
import { createDefaultWallets } from './defaults';
import {
  formatDateTimeDhaka,
  getTodayDateStr,
  resolveRecordDateStr,
} from './format';
import { validateAdminUpdateInput } from './adminAuth';
import { buildAllDataExportPayload } from './export';
import type {
  BankAccount,
  CashDepositRecord,
  DueRecord,
  ExpenseRecord,
  RechargeLoadRecord,
  RechargeNumber,
  Transaction,
} from '../types/ledger';

test('Cash In decreases wallet balance, increases Cash in Hand, and balances capital', () => {
  const wallets = createDefaultWallets();
  const initialCash = wallets.find((w) => w.isCashWallet)!.openingBalance;
  const initialBkash = wallets.find((w) => w.id === 'bkash-agent')!.openingBalance;

  const txs: Transaction[] = [
    {
      id: 't1',
      type: 'cash_in',
      walletId: 'bkash-agent',
      amount: 5000,
      commission: 20.5,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
  ];

  const live = computeLiveBalances(wallets, txs);
  assert.equal(live.walletBalances['bkash-agent'], initialBkash - 5000 + 20.5);
  assert.equal(live.cashBalance, initialCash + 5000);

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  assert.equal(summary.totalCashIn, 5000);
  assert.equal(summary.totalCommission, 20.5);
  assert.equal(summary.netProfit, 20.5);
  assert.equal(summary.capitalDifference, 0);
});

test('Cash Out increases wallet balance and decreases Cash in Hand', () => {
  const wallets = createDefaultWallets();
  const initialCash = wallets.find((w) => w.isCashWallet)!.openingBalance;
  const initialNagad = wallets.find((w) => w.id === 'nagad-agent')!.openingBalance;

  const txs: Transaction[] = [
    {
      id: 't2',
      type: 'cash_out',
      walletId: 'nagad-agent',
      amount: 4000,
      commission: 16.4,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const live = computeLiveBalances(wallets, txs);
  assert.equal(live.walletBalances['nagad-agent'], initialNagad + 4000 + 16.4);
  assert.equal(live.cashBalance, initialCash - 4000);

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  assert.equal(summary.capitalDifference, 0);
});

test('Due transaction increases Receivable instead of Cash and settles cleanly when collected', () => {
  const wallets = createDefaultWallets();
  const initialCash = wallets.find((w) => w.isCashWallet)!.openingBalance;

  const txs: Transaction[] = [
    {
      id: 't3',
      type: 'send_money',
      walletId: 'bkash-personal',
      amount: 1000,
      commission: 20,
      commissionTo: 'cash',
      isDue: true,
      b2bPaymentMode: 'cash',
      customerPhone: '01711000000',
      dateStr: '2026-12-15',
      timestamp: 1000,
    },
    {
      id: 't4',
      type: 'due_collected',
      walletId: 'cash-in-hand',
      amount: 1000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      customerPhone: '01711000000',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const day1 = computeDailySummary('2026-12-15', wallets, txs);
  // Due ONLY adds principal (1000); cash commission (20) stays in cash and NEVER enters receivable
  assert.equal(day1.cashClosingBalance, initialCash + 20);
  assert.equal(day1.totalReceivableEnd, 1000);
  assert.equal(day1.capitalDifference, 0);

  const day2 = computeDailySummary('2026-12-16', wallets, txs);
  // Day 2 opening balance carries forward Day 1 closing balance automatically!
  assert.equal(day2.cashOpeningBalance, initialCash + 20);
  assert.equal(day2.cashClosingBalance, initialCash + 1020);
  assert.equal(day2.totalReceivableEnd, 0);
  assert.equal(day2.capitalDifference, 0);
});

test('B2B credit receive & shop expense keep Total Capital Check matched', () => {
  const wallets = createDefaultWallets();
  const txs: Transaction[] = [
    {
      id: 't5',
      type: 'b2b_receive',
      walletId: 'bkash-agent',
      amount: 25000,
      commission: 0,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'credit',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 't6',
      type: 'expense',
      walletId: 'cash-in-hand',
      amount: 350,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      note: 'Tea & Snacks',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  assert.equal(summary.totalPayableEnd, 25000);
  assert.equal(summary.totalExpenses, 350);
  assert.equal(summary.netProfit, -350);
  assert.equal(summary.capitalDifference, 0);
});

test('Filter transactions by phone, provider, and date range and generate WhatsApp text', () => {
  const wallets = createDefaultWallets();
  const txs: Transaction[] = [
    {
      id: 't1',
      type: 'cash_in',
      walletId: 'bkash-agent',
      amount: 2000,
      commission: 8.2,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'cash',
      customerPhone: '01711223344',
      dateStr: '2026-12-15',
      timestamp: 1000,
    },
    {
      id: 't2',
      type: 'cash_out',
      walletId: 'nagad-agent',
      amount: 3000,
      commission: 12.3,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'cash',
      customerPhone: '01899887766',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const filtered = filterTransactions(txs, wallets, {
    startDate: '2026-12-15',
    endDate: '2026-12-16',
    provider: 'nagad',
    searchQuery: '01899',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 't2');

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  const waText = generateWhatsAppSummaryText(summary, 'এম.এস বিসমিল্লাহ ট্রেডার্স', 'bn');
  assert.ok(waText.includes('এম.এস বিসমিল্লাহ ট্রেডার্স'));
  assert.ok(waText.includes('Matched'));
});

test('Cash withdraw from digital wallet moves money to Cash in Hand (capital neutral), while from cash withdraws capital', () => {
  const wallets = createDefaultWallets();
  const txs: Transaction[] = [
    {
      id: 'cw-wallet',
      type: 'cash_withdraw',
      walletId: 'bkash-agent',
      amount: 5000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'cw-cash',
      type: 'cash_withdraw',
      walletId: 'cash-in-hand',
      amount: 1200,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const live = computeLiveBalances(wallets, txs);
  assert.equal(live.walletBalances['bkash-agent'], -5000);
  assert.equal(live.cashBalance, 5000 - 1200);
  assert.equal(live.totalCapital, -1200);

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  assert.equal(summary.capitalDifference, 0);
});

test('Due collected into a digital wallet increases wallet balance and reduces receivable', () => {
  const wallets = createDefaultWallets();
  const txs: Transaction[] = [
    {
      id: 'd1',
      type: 'cash_in',
      walletId: 'bkash-agent',
      amount: 3000,
      commission: 0,
      commissionTo: 'wallet',
      isDue: true,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'dc1',
      type: 'due_collected',
      walletId: 'nagad-personal',
      amount: 1500,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const live = computeLiveBalances(wallets, txs);
  assert.equal(live.walletBalances['bkash-agent'], -3000);
  assert.equal(live.walletBalances['nagad-personal'], 1500);
  assert.equal(live.cashBalance, 0);
  assert.equal(live.totalReceivable, 1500);

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  assert.equal(summary.capitalDifference, 0);
});

test('Recharge Load increases SIM balance, decreases Cash in Hand, and keeps capital matched', () => {
  const wallets = createDefaultWallets();
  const rechargeNumbers = [
    {
      id: 'rn-gp',
      label: 'GP লোড সিম',
      phoneNumber: '01711000111',
      operator: 'gp' as const,
      openingBalance: 1000,
      color: '#0093E9',
      sortOrder: 1,
    },
  ];
  const rechargeLoads = [
    {
      id: 'rl-1',
      rechargeNumberId: 'rn-gp',
      rechargeLabel: 'GP লোড সিম',
      rechargePhone: '01711000111',
      operator: 'gp' as const,
      amount: 2000,
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
  ];

  const live = computeLiveBalances(wallets, [], 0, 0, rechargeNumbers, rechargeLoads);
  assert.equal(live.rechargeBalances['rn-gp'], 3000);
  assert.equal(live.totalRechargeBalance, 3000);
  assert.equal(live.cashBalance, -2000);
  assert.equal(live.totalCapital, 1000);

  const summary = computeDailySummary('2026-12-16', wallets, [], 0, 0, rechargeNumbers, rechargeLoads);
  assert.equal(summary.totalRechargeLoad, 2000);
  assert.equal(summary.totalRechargeClosing, 3000);
  assert.equal(summary.capitalDifference, 0);
});

test('Per-thousand commission converts accurately to percentage and computes total commission', () => {
  assert.equal(perThousandToRate(4.2), 0.42);
  assert.equal(perThousandToRate(20), 2);
  assert.equal(perThousandToRate(27), 2.7);
  assert.equal(rateToPerThousand(1.85), 18.5);
  assert.equal(rateToPerThousand(0.41), 4.1);

  assert.equal(formatPercentFromPerThousand(4.2, 'bn'), '০.৪২%');
  assert.equal(formatPercentFromPerThousand(20, 'bn'), '২.০০%');
  assert.equal(formatPercentFromPerThousand(27, 'en'), '2.70%');

  assert.equal(calcCommissionFromPerThousand(5000, 4.2), 21);
  assert.equal(calcCommissionFromPerThousand(1000, 27), 27);
  assert.equal(calcCommissionFromPerThousand(2500, 18.5), 46.25);
  assert.equal(calcCommissionFromPerThousand(0, 20), 0);
  assert.equal(calcCommissionFromPerThousand(1000, 0), 0);
});

test('Agent wallets use separate Cash-In and Cash-Out commissions while non-agent wallets always return 0', () => {
  const agentWallet = {
    id: 'bkash-agent-custom',
    name: 'বিকাশ এজেন্ট',
    provider: 'bkash' as const,
    accountType: 'agent' as const,
    openingBalance: 0,
    defaultCommissionRate: 0.41,
    cashInCommissionPerThousand: 4.2,
    cashInCommissionRate: 0.42,
    cashOutCommissionPerThousand: 5.5,
    cashOutCommissionRate: 0.55,
    color: '#E2136E',
    isCashWallet: false,
    sortOrder: 1,
  };
  const personalWallet = {
    ...agentWallet,
    id: 'bkash-personal-custom',
    accountType: 'personal' as const,
    cashInCommissionPerThousand: 20,
    cashOutCommissionPerThousand: 20,
  };
  const cashWallet = {
    ...agentWallet,
    id: 'cash-in-hand',
    accountType: 'cash' as const,
    isCashWallet: true,
  };

  assert.equal(getAgentCommissionPerThousand(agentWallet, 'cash_in'), 4.2);
  assert.equal(getAgentCommissionPerThousand(agentWallet, 'cash_out'), 5.5);
  assert.equal(getAgentCommissionPerThousand(agentWallet, 'send_money'), 0);
  assert.equal(getAgentCommissionPerThousand(agentWallet, 'bill_pay'), 0);

  assert.equal(getAgentCommissionPerThousand(personalWallet, 'cash_in'), 0);
  assert.equal(getAgentCommissionPerThousand(personalWallet, 'cash_out'), 0);
  assert.equal(getAgentCommissionPerThousand(cashWallet, 'cash_in'), 0);

  assert.equal(
    calcCommissionFromPerThousand(10000, getAgentCommissionPerThousand(agentWallet, 'cash_in')),
    42
  );
  assert.equal(
    calcCommissionFromPerThousand(10000, getAgentCommissionPerThousand(agentWallet, 'cash_out')),
    55
  );
});

test('Mobile recharge from recharge_number SIM deducts SIM balance for both cash and due while keeping capital matched', () => {
  const wallets = createDefaultWallets();
  const rechargeNumbers = [
    {
      id: 'rn-gp',
      label: 'GP লোড সিম',
      phoneNumber: '01711223344',
      operator: 'gp' as const,
      openingBalance: 1000,
      color: '#0093E9',
      sortOrder: 1,
    },
  ];
  const txs: Transaction[] = [
    {
      id: 'rch-cash',
      type: 'recharge',
      walletId: 'rn-gp',
      sourceKind: 'recharge_number',
      paymentMode: 'online',
      amount: 100,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      customerPhone: '01799000111',
      transactionId: 'TRX-RCH-1',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'rch-due',
      type: 'recharge',
      walletId: 'rn-gp',
      sourceKind: 'recharge_number',
      paymentMode: 'online',
      amount: 200,
      commission: 0,
      commissionTo: 'cash',
      isDue: true,
      b2bPaymentMode: 'cash',
      customerPhone: '01799000222',
      transactionId: 'TRX-RCH-2',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const live = computeLiveBalances(wallets, txs, 0, 0, rechargeNumbers, []);
  assert.equal(live.rechargeBalances['rn-gp'], 700);
  assert.equal(live.cashBalance, 100);
  assert.equal(live.totalReceivable, 200);
  assert.equal(live.totalCapital, 1000);

  const summary = computeDailySummary('2026-12-16', wallets, txs, 0, 0, rechargeNumbers, []);
  assert.equal(summary.totalRecharge, 300);
  assert.equal(summary.totalRechargeClosing, 700);
  assert.equal(summary.capitalDifference, 0);
});

test('Expense, due collection, and payable paid via recharge_number SIM keep capital matched', () => {
  const wallets = createDefaultWallets();
  const rechargeNumbers = [
    {
      id: 'rn-robi',
      label: 'Robi লোড সিম',
      phoneNumber: '01811223344',
      operator: 'robi' as const,
      openingBalance: 1000,
      color: '#E53935',
      sortOrder: 1,
    },
  ];
  const txs: Transaction[] = [
    {
      id: 'exp-sim',
      type: 'expense',
      walletId: 'rn-robi',
      sourceKind: 'recharge_number',
      paymentMode: 'online',
      amount: 50,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      transactionId: 'TRX-EXP-1',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'dc-sim',
      type: 'due_collected',
      walletId: 'rn-robi',
      sourceKind: 'recharge_number',
      paymentMode: 'online',
      amount: 300,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      transactionId: 'TRX-DC-1',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
    {
      id: 'pp-sim',
      type: 'payable_paid',
      walletId: 'rn-robi',
      sourceKind: 'recharge_number',
      paymentMode: 'online',
      amount: 150,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      transactionId: 'TRX-PP-1',
      dateStr: '2026-12-16',
      timestamp: 3000,
    },
  ];

  const live = computeLiveBalances(wallets, txs, 500, 400, rechargeNumbers, []);
  // 1000 - 50 + 300 - 150 = 1100
  assert.equal(live.rechargeBalances['rn-robi'], 1100);
  assert.equal(live.cashBalance, 0);
  assert.equal(live.totalReceivable, 200);
  assert.equal(live.totalPayable, 250);

  const summary = computeDailySummary('2026-12-16', wallets, txs, 500, 400, rechargeNumbers, []);
  assert.equal(summary.totalExpenses, 50);
  assert.equal(summary.totalRechargeClosing, 1100);
  assert.equal(summary.capitalDifference, 0);
});

test('B2B receive and send on agent wallet balance cash/receivable and filterTransactions matches transactionId', () => {
  const wallets = createDefaultWallets();
  const txs: Transaction[] = [
    {
      id: 'b2b-1',
      type: 'b2b_receive',
      walletId: 'bkash-agent',
      sourceKind: 'wallet',
      paymentMode: 'online',
      amount: 5000,
      commission: 0,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'cash',
      transactionId: 'TRX-B2B-IN',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'b2b-2',
      type: 'b2b_send',
      walletId: 'bkash-agent',
      sourceKind: 'wallet',
      paymentMode: 'online',
      amount: 2000,
      commission: 0,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'credit',
      transactionId: 'TRX-B2B-OUT',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  const live = computeLiveBalances(wallets, txs);
  assert.equal(live.walletBalances['bkash-agent'], 3000);
  assert.equal(live.cashBalance, -5000);
  assert.equal(live.totalReceivable, 2000);

  const summary = computeDailySummary('2026-12-16', wallets, txs);
  assert.equal(summary.totalB2BReceive, 5000);
  assert.equal(summary.totalB2BSend, 2000);
  assert.equal(summary.capitalDifference, 0);

  const matched = filterTransactions(txs, wallets, {
    searchQuery: 'trx-b2b-out',
  });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].id, 'b2b-2');
});

test('resolveWalletAgentCompanyName returns custom name, provider fallback, or empty string for cash', () => {
  const wallets = createDefaultWallets();
  const cashWallet = wallets.find((w) => w.isCashWallet)!;
  const bkashAgent = wallets.find((w) => w.id === 'bkash-agent')!;
  const customAgent = { ...bkashAgent, agentCompanyName: 'বিকাশ লিমিটেড' };

  assert.equal(resolveWalletAgentCompanyName(cashWallet), '');
  assert.equal(resolveWalletAgentCompanyName(undefined), '');
  assert.equal(resolveWalletAgentCompanyName(bkashAgent), 'বিকাশ');
  assert.equal(resolveWalletAgentCompanyName(customAgent), 'বিকাশ লিমিটেড');
});

test('resolveSourceMeta prefers saved metadata, falls back to wallets/rechargeNumbers, and never returns undefined strings', () => {
  const wallets = createDefaultWallets().map((w) =>
    w.id === 'bkash-agent'
      ? { ...w, accountNumber: '01700998877', agentCompanyName: 'বিকাশ লিমিটেড' }
      : w
  );
  const rechargeNumbers = [
    {
      id: 'rn-gp',
      label: 'GP লোড সিম',
      phoneNumber: '01711223344',
      operator: 'gp' as const,
      openingBalance: 1000,
      color: '#0093E9',
      sortOrder: 1,
    },
  ];

  // Saved snapshot takes priority even after wallet edits
  const saved = resolveSourceMeta({
    walletId: 'bkash-agent',
    txType: 'b2b_receive',
    savedName: 'পুরোনো এজেন্ট',
    savedNumber: '01755667788',
    savedCompany: 'বিকাশ ডিস্ট্রিবিউটর',
    wallets,
    rechargeNumbers,
  });
  assert.equal(saved.walletName, 'পুরোনো এজেন্ট');
  assert.equal(saved.walletNumber, '01755667788');
  assert.equal(saved.agentCompanyName, 'বিকাশ ডিস্ট্রিবিউটর');
  assert.equal(saved.isB2B, true);
  assert.equal(saved.isCash, false);

  // Legacy fallback resolves from current wallets & rechargeNumbers
  const legacyWallet = resolveSourceMeta({
    walletId: 'bkash-agent',
    txType: 'b2b_send',
    wallets,
    rechargeNumbers,
  });
  assert.equal(legacyWallet.walletName, 'বিকাশ (এজেন্ট)');
  assert.equal(legacyWallet.walletNumber, '01700998877');
  assert.equal(legacyWallet.agentCompanyName, 'বিকাশ লিমিটেড');
  assert.equal(legacyWallet.isB2B, true);

  const legacySim = resolveSourceMeta({
    walletId: 'rn-gp',
    sourceKind: 'recharge_number',
    paymentMode: 'online',
    wallets,
    rechargeNumbers,
  });
  assert.equal(legacySim.walletName, 'GP লোড সিম');
  assert.equal(legacySim.walletNumber, '01711223344');
  assert.equal(legacySim.isSim, true);
  assert.equal(legacySim.isB2B, false);

  // Missing ID returns empty strings cleanly (never undefined / null)
  const missing = resolveSourceMeta({
    walletId: 'deleted-wallet-id',
    wallets,
    rechargeNumbers,
  });
  assert.equal(missing.walletName, '');
  assert.equal(missing.walletNumber, '');
  assert.equal(missing.agentCompanyName, '');
});

test('filterTransactions matches walletNumber and agentCompanyName', () => {
  const wallets = createDefaultWallets().map((w) =>
    w.id === 'bkash-agent'
      ? { ...w, accountNumber: '01700998877', agentCompanyName: 'বিকাশ লিমিটেড' }
      : w
  );
  const txs: Transaction[] = [
    {
      id: 't-b2b',
      type: 'b2b_receive',
      walletId: 'bkash-agent',
      walletName: 'বিকাশ (এজেন্ট)',
      walletNumber: '01700998877',
      agentCompanyName: 'বিকাশ লিমিটেড',
      amount: 1000,
      commission: 0,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 't-cash',
      type: 'expense',
      walletId: 'cash-in-hand',
      amount: 100,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
  ];

  assert.equal(filterTransactions(txs, wallets, { searchQuery: '01700998877' }).length, 1);
  assert.equal(filterTransactions(txs, wallets, { searchQuery: 'লিমিটেড' }).length, 1);
});

test('getDueTypeBadgeLabel maps transaction codes and Bengali labels cleanly', () => {
  assert.equal(getDueTypeBadgeLabel('cash_in', 'receivable'), 'ক্যাশ-ইন (বাকি)');
  assert.equal(getDueTypeBadgeLabel('bill_pay', 'receivable'), 'বিল পে (বাকি)');
  assert.equal(getDueTypeBadgeLabel('recharge', 'receivable'), 'মোবাইল রিচার্জ (বাকি)');
  assert.equal(getDueTypeBadgeLabel('b2b_send', 'receivable'), 'বিটুবি (বাকি)');
  assert.equal(getDueTypeBadgeLabel('b2b_receive', 'payable'), 'বিটুবি লোড (দেনা)');
  assert.equal(getDueTypeBadgeLabel('due_given', 'receivable'), 'নগদ বাকি');
  assert.equal(getDueTypeBadgeLabel('due_collected', 'receivable'), 'বাকি আদায়');
  assert.equal(getDueTypeBadgeLabel('payable_paid', 'payable'), 'দেনা পরিশোধ');
  assert.equal(getDueTypeBadgeLabel('expense', 'payable'), 'দোকানের খরচ');
  assert.equal(getDueTypeBadgeLabel('custom_label', 'receivable'), 'custom_label');
  assert.equal(getDueTypeBadgeLabel('undefined', 'receivable'), 'বাকি');
  assert.equal(getDueTypeBadgeLabel('', 'payable'), 'দেনা');
});

test('resolveDueRecordMeta prefers saved fields, falls back to linkedTransactionId/wallets/SIMs, and avoids undefined strings', () => {
  const wallets = createDefaultWallets().map((w) =>
    w.id === 'bkash-agent'
      ? { ...w, accountNumber: '01700998877', agentCompanyName: 'বিকাশ লিমিটেড' }
      : w
  );
  const rechargeNumbers = [
    {
      id: 'rn-gp',
      label: 'GP লোড সিম',
      phoneNumber: '01711223344',
      operator: 'gp' as const,
      openingBalance: 1000,
      color: '#0093E9',
      sortOrder: 1,
    },
  ];
  const transactions: Transaction[] = [
    {
      id: 'tx-legacy-b2b',
      type: 'b2b_receive',
      walletId: 'bkash-agent',
      sourceKind: 'wallet',
      paymentMode: 'online',
      amount: 1500,
      commission: 0,
      commissionTo: 'wallet',
      isDue: false,
      b2bPaymentMode: 'credit',
      customerName: 'করিম ডিস্ট্রিবিউটর',
      customerPhone: '01811223344',
      transactionId: 'TRX-LEG-1',
      note: 'পুরোনো বিটুবি দেনা',
      dateStr: '2026-12-16',
      timestamp: 1700000000000,
    },
  ];

  // Saved fields take priority
  const directDue: DueRecord = {
    id: 'due-1',
    kind: 'receivable',
    personName: 'রহিম স্টোর',
    phone: '01712345678',
    totalAmount: 500,
    paidAmount: 0,
    status: 'open',
    dueType: 'recharge',
    transactionType: 'recharge',
    simId: 'rn-gp',
    sourceKind: 'recharge_number',
    serviceName: 'GP লোড সিম',
    paymentMode: 'online',
    paymentMethod: 'অনলাইন পেমেন্ট',
    transactionId: 'TRX-RCH-DUE',
    note: 'রিচার্জ বাকি',
    dateStr: '2026-12-16',
    timestamp: 1700000005000,
  };
  const directMeta = resolveDueRecordMeta(directDue, wallets, rechargeNumbers, transactions);
  assert.equal(directMeta.partyName, 'রহিম স্টোর');
  assert.equal(directMeta.phone, '01712345678');
  assert.equal(directMeta.typeLabel, 'মোবাইল রিচার্জ (বাকি)');
  assert.equal(directMeta.sourceMeta.isSim, true);
  assert.equal(directMeta.sourceMeta.walletName, 'GP লোড সিম');
  assert.equal(directMeta.sourceMeta.walletNumber, '01711223344');
  assert.equal(directMeta.sourceMeta.paymentMethodLabel, 'অনলাইন পেমেন্ট');
  assert.equal(directMeta.transactionId, 'TRX-RCH-DUE');
  assert.equal(directMeta.timestamp, 1700000005000);

  // Legacy due missing wallet/type/timestamp recovers from linkedTransactionId
  const legacyDue: DueRecord = {
    id: 'due-legacy',
    kind: 'payable',
    personName: '',
    totalAmount: 1500,
    paidAmount: 0,
    status: 'open',
    dateStr: '2026-12-16',
    linkedTransactionId: 'tx-legacy-b2b',
  };
  const legacyMeta = resolveDueRecordMeta(legacyDue, wallets, rechargeNumbers, transactions);
  assert.equal(legacyMeta.partyName, 'করিম ডিস্ট্রিবিউটর');
  assert.equal(legacyMeta.phone, '01811223344');
  assert.equal(legacyMeta.typeLabel, 'বিটুবি লোড (দেনা)');
  assert.equal(legacyMeta.sourceMeta.isB2B, true);
  assert.equal(legacyMeta.sourceMeta.walletName, 'বিকাশ (এজেন্ট)');
  assert.equal(legacyMeta.sourceMeta.walletNumber, '01700998877');
  assert.equal(legacyMeta.sourceMeta.agentCompanyName, 'বিকাশ লিমিটেড');
  assert.equal(legacyMeta.transactionId, 'TRX-LEG-1');
  assert.equal(legacyMeta.timestamp, 1700000000000);

  // Completely sparse record produces zero undefined/null strings
  const sparseDue: DueRecord = {
    id: 'due-sparse',
    kind: 'receivable',
    personName: 'undefined',
    phone: 'null',
    totalAmount: 200,
    paidAmount: 0,
    status: 'open',
    dateStr: '2026-12-16',
  };
  const sparseMeta = resolveDueRecordMeta(sparseDue, wallets, rechargeNumbers, []);
  assert.equal(sparseMeta.partyName, 'কাস্টমার');
  assert.equal(sparseMeta.phone, '');
  assert.equal(sparseMeta.hasSource, false);
  assert.equal(sparseMeta.transactionId, '');
});

test('isCashWalletEntity and isCashPaymentSource accurately distinguish physical cash from Nagad, SIM, and Bank', () => {
  const wallets = createDefaultWallets();
  const cashWallet = wallets.find((w) => w.isCashWallet)!;
  const nagadAgent = wallets.find((w) => w.id === 'nagad-agent')!;
  const nagadPersonal = wallets.find((w) => w.id === 'nagad-personal')!;
  const sampleBank: BankAccount = {
    id: 'bank-ibbl',
    bankName: 'ইসলামী ব্যাংক',
    accountNumber: '205011223344',
    openingBalance: 10000,
    color: '#0F766E',
    sortOrder: 1,
  };

  assert.equal(isCashWalletEntity(cashWallet), true);
  assert.equal(isCashWalletEntity(nagadAgent), false);
  assert.equal(isCashWalletEntity(nagadPersonal), false);

  // Legacy bad record with paymentMode: 'online' for cash wallet MUST resolve to cash
  assert.equal(
    isCashPaymentSource({
      walletId: 'cash-in-hand',
      paymentMode: 'online',
      wallet: cashWallet,
    }),
    true
  );
  assert.equal(
    isCashPaymentSource({
      walletName: 'নগদ ক্যাশ',
      paymentMode: 'online',
    }),
    true
  );
  assert.equal(
    isCashPaymentSource({
      walletId: 'some-id',
      method: 'cash',
      paymentMode: 'online',
    }),
    true
  );

  // Nagad digital wallets, bank accounts, and recharge SIMs must NEVER resolve to cash
  assert.equal(isCashPaymentSource({ wallet: nagadAgent, walletId: nagadAgent.id }), false);
  assert.equal(isCashPaymentSource({ wallet: nagadPersonal, walletId: nagadPersonal.id }), false);
  assert.equal(
    isCashPaymentSource({
      walletId: sampleBank.id,
      sourceKind: 'bank_account',
      bankAccount: sampleBank,
      paymentMode: 'cash',
    }),
    false
  );
  assert.equal(
    isCashPaymentSource({
      walletId: 'rn-gp',
      sourceKind: 'recharge_number',
      paymentMode: 'cash',
    }),
    false
  );
});

test('getDueRemainingAmount, isDueActive, and computeActiveDueTotals exclude paid/settled records', () => {
  const dues: DueRecord[] = [
    {
      id: 'd-open',
      kind: 'receivable',
      personName: 'করিম',
      totalAmount: 1000,
      paidAmount: 400,
      remainingAmount: 600,
      status: 'open',
      dateStr: '2026-12-16',
    },
    {
      id: 'd-paid',
      kind: 'receivable',
      personName: 'রহিম',
      totalAmount: 500,
      paidAmount: 500,
      remainingAmount: 0,
      status: 'paid',
      isSettled: true,
      dateStr: '2026-12-16',
    },
    {
      id: 'd-settled-legacy',
      kind: 'payable',
      personName: 'ডিস্ট্রিবিউটর',
      totalAmount: 2000,
      paidAmount: 2000,
      status: 'settled',
      dateStr: '2026-12-16',
    },
    {
      id: 'd-payable-open',
      kind: 'payable',
      personName: 'সাপ্লায়ার',
      totalAmount: 1500,
      paidAmount: 200,
      status: 'open',
      dateStr: '2026-12-16',
    },
  ];

  assert.equal(getDueRemainingAmount(dues[0]), 600);
  assert.equal(isDueActive(dues[0]), true);
  assert.equal(getDueRemainingAmount(dues[1]), 0);
  assert.equal(isDueActive(dues[1]), false);
  assert.equal(isDueActive(dues[2]), false);
  assert.equal(getDueRemainingAmount(dues[3]), 1300);

  const totals = computeActiveDueTotals(dues);
  assert.equal(totals.totalReceivable, 600);
  assert.equal(totals.totalPayable, 1300);
});

test('All 4 bank transaction types update bank, cash, and receivable accurately and keep capital matched', () => {
  const wallets = createDefaultWallets();
  const banks: BankAccount[] = [
    {
      id: 'bank-1',
      bankName: 'ইসলামী ব্যাংক',
      accountHolderName: 'এম.এস বিসমিল্লাহ ট্রেডার্স',
      accountNumber: '205011223344',
      openingBalance: 10000,
      color: '#0F766E',
      sortOrder: 1,
    },
  ];

  const txs: Transaction[] = [
    {
      id: 'b-dep',
      type: 'bank_deposit',
      walletId: 'bank-1',
      bankId: 'bank-1',
      bankName: 'ইসলামী ব্যাংক',
      accountNumber: '205011223344',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 5000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'b-wd',
      type: 'bank_withdraw',
      walletId: 'bank-1',
      bankId: 'bank-1',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 2000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
    {
      id: 'b-tr-cash',
      type: 'bank_transfer',
      walletId: 'bank-1',
      bankId: 'bank-1',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 3000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 3000,
    },
    {
      id: 'b-tr-due',
      type: 'bank_transfer',
      walletId: 'bank-1',
      bankId: 'bank-1',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 1500,
      commission: 0,
      commissionTo: 'cash',
      isDue: true,
      customerName: 'সাহেদ ট্রেডার্স',
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 4000,
    },
    {
      id: 'b-rcv',
      type: 'bank_receive',
      walletId: 'bank-1',
      bankId: 'bank-1',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 4000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 5000,
    },
  ];

  // Bank: 10000 + 5000 - 2000 - 3000 - 1500 + 4000 = 12500
  // Cash: 0 - 5000 + 2000 + 3000 + 0 - 4000 = -4000
  // Receivable: 1500
  // Total Capital: 12500 - 4000 + 1500 = 10000 (unchanged!)
  const live = computeLiveBalances(wallets, txs, 0, 0, [], [], banks);
  assert.equal(live.bankBalances['bank-1'], 12500);
  assert.equal(live.totalBankBalance, 12500);
  assert.equal(live.cashBalance, -4000);
  assert.equal(live.totalReceivable, 1500);
  assert.equal(live.totalCapital, 10000);

  const summary = computeDailySummary('2026-12-16', wallets, txs, 0, 0, [], [], banks);
  assert.equal(summary.totalBankOpening, 10000);
  assert.equal(summary.totalBankClosing, 12500);
  assert.equal(summary.totalBankDeposit, 5000);
  assert.equal(summary.totalBankWithdraw, 2000);
  assert.equal(summary.totalBankTransfer, 4500);
  assert.equal(summary.totalBankReceive, 4000);
  assert.equal(summary.bankBreakdowns.length, 1);
  assert.equal(summary.bankBreakdowns[0].depositTotal, 9000);
  assert.equal(summary.bankBreakdowns[0].withdrawTotal, 6500);
  assert.equal(summary.capitalDifference, 0);

  const waText = generateWhatsAppSummaryText(summary, 'এম.এস বিসমিল্লাহ ট্রেডার্স', 'bn');
  assert.ok(waText.includes('ইসলামী ব্যাংক'));
  assert.ok(waText.includes('205011223344'));
  assert.ok(waText.includes('Matched'));
});

test('Bank expense, due collection, payable paid, cash withdrawal, and bank filter work seamlessly', () => {
  const wallets = createDefaultWallets();
  const banks: BankAccount[] = [
    {
      id: 'bank-dbbl',
      bankName: 'ডাচ-বাংলা ব্যাংক',
      accountNumber: '115101009988',
      openingBalance: 20000,
      color: '#1E3A8A',
      sortOrder: 1,
    },
  ];
  const txs: Transaction[] = [
    {
      id: 'b-exp',
      type: 'expense',
      walletId: 'bank-dbbl',
      bankId: 'bank-dbbl',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 500,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 1000,
    },
    {
      id: 'b-dc',
      type: 'due_collected',
      walletId: 'bank-dbbl',
      bankId: 'bank-dbbl',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 1000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 2000,
    },
    {
      id: 'b-pp',
      type: 'payable_paid',
      walletId: 'bank-dbbl',
      bankId: 'bank-dbbl',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 2500,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 3000,
    },
    {
      id: 'b-cw',
      type: 'cash_withdraw',
      walletId: 'bank-dbbl',
      bankId: 'bank-dbbl',
      sourceKind: 'bank_account',
      paymentMode: 'online',
      amount: 3000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 4000,
    },
    {
      id: 'cash-exp',
      type: 'expense',
      walletId: 'cash-in-hand',
      amount: 100,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-16',
      timestamp: 5000,
    },
  ];

  // Bank: 20000 - 500 + 1000 - 2500 - 3000 = 15000
  // Cash: 0 + 3000 - 100 = 2900
  // Receivable: 1000 - 1000 = 0
  // Payable: 2500 - 2500 = 0
  const live = computeLiveBalances(wallets, txs, 1000, 2500, [], [], banks);
  assert.equal(live.bankBalances['bank-dbbl'], 15000);
  assert.equal(live.cashBalance, 2900);
  assert.equal(live.totalReceivable, 0);
  assert.equal(live.totalPayable, 0);

  const summary = computeDailySummary('2026-12-16', wallets, txs, 1000, 2500, [], [], banks);
  assert.equal(summary.totalExpenses, 600);
  assert.equal(summary.capitalDifference, 0);

  const byBankProvider = filterTransactions(txs, wallets, { provider: 'bank' }, banks);
  assert.equal(byBankProvider.length, 4);

  const byBankSearch = filterTransactions(txs, wallets, { searchQuery: '115101009988' }, banks);
  assert.equal(byBankSearch.length, 4);

  const resolvedBank = resolveSourceMeta({
    walletId: 'bank-dbbl',
    sourceKind: 'bank_account',
    wallets,
    rechargeNumbers: [],
    bankAccounts: banks,
  });
  assert.equal(resolvedBank.isBank, true);
  assert.equal(resolvedBank.isCash, false);
  assert.equal(resolvedBank.walletName, 'ডাচ-বাংলা ব্যাংক');
  assert.equal(resolvedBank.walletNumber, '115101009988');
  assert.equal(resolvedBank.paymentMethodLabel, 'অনলাইন পেমেন্ট');
});

test('sortDuesPendingFirst always places active dues before paid/settled items', () => {
  const dues: DueRecord[] = [
    {
      id: 'paid-newest',
      kind: 'receivable',
      personName: 'পরিশোধিত কাস্টমার',
      totalAmount: 500,
      paidAmount: 500,
      remainingAmount: 0,
      status: 'paid',
      isSettled: true,
      dateStr: '2026-12-22',
      timestamp: 5000,
      settledAt: 9000,
    },
    {
      id: 'open-older',
      kind: 'receivable',
      personName: 'বাকি ১',
      totalAmount: 1000,
      paidAmount: 200,
      remainingAmount: 800,
      status: 'open',
      dateStr: '2026-12-20',
      timestamp: 1000,
    },
    {
      id: 'open-newer',
      kind: 'payable',
      personName: 'দেনা ১',
      totalAmount: 2000,
      paidAmount: 0,
      remainingAmount: 2000,
      status: 'open',
      dateStr: '2026-12-21',
      timestamp: 3000,
    },
  ];

  const sorted = sortDuesPendingFirst(dues);
  assert.deepEqual(
    sorted.map((d) => d.id),
    ['open-newer', 'open-older', 'paid-newest']
  );
});

test('isB2BDueRecord detects B2B receivable dues from type, sourceType, or linkedTransactionId and excludes payables', () => {
  const linkedTx: Transaction = {
    id: 'tx-b2b-send',
    type: 'b2b_send',
    walletId: 'bkash-agent',
    amount: 3000,
    commission: 0,
    commissionTo: 'cash',
    isDue: false,
    b2bPaymentMode: 'credit',
    dateStr: '2026-12-22',
    timestamp: 1000,
  };

  assert.equal(
    isB2BDueRecord({
      id: 'd1',
      kind: 'receivable',
      personName: 'এজেন্ট',
      totalAmount: 3000,
      paidAmount: 0,
      status: 'open',
      transactionType: 'b2b_send',
      dateStr: '2026-12-22',
    }),
    true
  );
  assert.equal(
    isB2BDueRecord({
      id: 'd2',
      kind: 'receivable',
      personName: 'এজেন্ট ২',
      totalAmount: 3000,
      paidAmount: 0,
      status: 'open',
      sourceType: 'বিটুবি (বাকি)',
      dateStr: '2026-12-22',
    }),
    true
  );
  assert.equal(
    isB2BDueRecord(
      {
        id: 'd3',
        kind: 'receivable',
        personName: 'এজেন্ট ৩',
        totalAmount: 3000,
        paidAmount: 0,
        status: 'open',
        linkedTransactionId: 'tx-b2b-send',
        dateStr: '2026-12-22',
      },
      [linkedTx]
    ),
    true
  );
  assert.equal(
    isB2BDueRecord({
      id: 'd4',
      kind: 'payable',
      personName: 'ডিস্ট্রিবিউটর',
      totalAmount: 3000,
      paidAmount: 0,
      status: 'open',
      transactionType: 'b2b_receive',
      dateStr: '2026-12-22',
    }),
    false
  );
});

test('computeNoteBreakdownTotal calculates preset and custom denomination sums accurately', () => {
  const total = computeNoteBreakdownTotal([
    { denomination: 1000, count: 2 },
    { denomination: 500, count: 3 },
    { denomination: 100, count: 4 },
    { denomination: 25, count: 2 },
    { denomination: 0, count: 5 },
    { denomination: -50, count: 2 },
  ]);
  assert.equal(total, 3950);
  assert.equal(computeNoteBreakdownTotal([]), 0);
});

test('checkInsufficientBalance blocks deducting ops when balance is 0 or short and never blocks additions', () => {
  // Additions are NEVER blocked even at 0 balance
  assert.equal(
    checkInsufficientBalance({
      txType: 'cash_deposit',
      amount: 5000,
      isFromCash: true,
      sourceName: 'নগদ ক্যাশ',
      sourceBalance: 0,
      cashBalance: 0,
    }),
    null
  );
  assert.equal(
    checkInsufficientBalance({
      txType: 'due_collected',
      amount: 500,
      isFromCash: true,
      sourceName: 'নগদ ক্যাশ',
      sourceBalance: 0,
      cashBalance: 0,
    }),
    null
  );
  assert.equal(
    checkInsufficientBalance({
      txType: 'b2b_receive',
      amount: 10000,
      isFromCash: false,
      b2bPaymentMode: 'credit',
      sourceName: 'বিকাশ (এজেন্ট)',
      sourceBalance: 0,
      cashBalance: 0,
    }),
    null
  );

  // Digital wallet deduction blocked when balance is 0 or short
  const cashInShort = checkInsufficientBalance({
    txType: 'cash_in',
    amount: 1000,
    isFromCash: false,
    sourceName: 'বিকাশ (এজেন্ট)',
    sourceBalance: 500,
    cashBalance: 5000,
  });
  assert.deepEqual(cashInShort, {
    sourceName: 'বিকাশ (এজেন্ট)',
    currentBalance: 500,
    requiredAmount: 1000,
  });

  // Cash-out checks Cash in Hand
  const cashOutShort = checkInsufficientBalance({
    txType: 'cash_out',
    amount: 2000,
    isFromCash: false,
    sourceName: 'নগদ (এজেন্ট)',
    sourceBalance: 10000,
    cashBalance: 0,
  });
  assert.deepEqual(cashOutShort, {
    sourceName: 'নগদ ক্যাশ (হাতে টাকা)',
    currentBalance: 0,
    requiredAmount: 2000,
  });

  // Recharge Load checks Cash in Hand
  const rloadShort = checkInsufficientBalance({
    txType: 'recharge_load',
    amount: 500,
    isFromCash: true,
    sourceName: 'নগদ ক্যাশ (হাতে টাকা)',
    sourceBalance: 200,
    cashBalance: 200,
  });
  assert.deepEqual(rloadShort, {
    sourceName: 'নগদ ক্যাশ (হাতে টাকা)',
    currentBalance: 200,
    requiredAmount: 500,
  });

  // Exact balance passes
  assert.equal(
    checkInsufficientBalance({
      txType: 'expense',
      amount: 300,
      isFromCash: true,
      sourceName: 'নগদ ক্যাশ',
      sourceBalance: 300,
      cashBalance: 300,
    }),
    null
  );
  assert.equal(
    checkInsufficientBalance({
      txType: 'payable_paid',
      amount: 1500,
      isFromCash: false,
      sourceName: 'ইসলামী ব্যাংক',
      sourceBalance: 1500,
      cashBalance: 0,
    }),
    null
  );
});

test('cash_deposit increases cash balance and keeps Daily Summary capitalDifference at 0', () => {
  const wallets = createDefaultWallets();
  const txs: Transaction[] = [
    {
      id: 'dep-1',
      type: 'cash_deposit',
      walletId: 'cash-in-hand',
      sourceKind: 'wallet',
      paymentMode: 'cash',
      amount: 5000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      customerName: 'মালিকের পুঁজি',
      dateStr: '2026-12-22',
      timestamp: 1000,
    },
  ];
  const live = computeLiveBalances(wallets, txs);
  assert.equal(live.cashBalance, 5000);
  assert.equal(live.totalCapital, 5000);

  const summary = computeDailySummary('2026-12-22', wallets, txs);
  assert.equal(summary.cashClosingBalance, 5000);
  assert.equal(summary.capitalDifference, 0);
});

test('getTodayDateStr and resolveRecordDateStr respect Asia/Dhaka local date boundaries', () => {
  // 2026-12-22T18:30:00Z is 2026-12-23 00:30:00 in Asia/Dhaka (+06:00)
  const lateUtc = new Date('2026-12-22T18:30:00.000Z');
  assert.equal(getTodayDateStr(lateUtc), '2026-12-23');

  // ISO date string is preserved (for explicit/backdated entries)
  assert.equal(resolveRecordDateStr({ dateStr: '2026-12-20', timestamp: lateUtc.getTime() }), '2026-12-20');

  // Full ISO timestamp string converts to Asia/Dhaka date
  assert.equal(resolveRecordDateStr({ dateStr: '2026-12-22T18:30:00.000Z' }), '2026-12-23');

  // Missing dateStr falls back to timestamp in Asia/Dhaka
  assert.equal(resolveRecordDateStr({ timestamp: lateUtc.getTime() }), '2026-12-23');
});

test('computeDailySummary reconciles all collections without double-counting, verifies invariants, and syncs WhatsApp report', () => {
  const wallets = createDefaultWallets();
  const sims: RechargeNumber[] = [
    {
      id: 'sim-gp',
      label: 'GP লোড সিম',
      phoneNumber: '01700000001',
      operator: 'gp',
      openingBalance: 1000,
      color: '#0EA5E9',
      sortOrder: 1,
    },
  ];
  const banks: BankAccount[] = [
    {
      id: 'bank-ibbl',
      bankName: 'ইসলামী ব্যাংক',
      accountNumber: '2050123456',
      openingBalance: 5000,
      color: '#0F766E',
      sortOrder: 1,
    },
  ];

  const txs: Transaction[] = [
    // Cash deposit (mirrored in cashDeposits below — must NOT double count)
    {
      id: 'tx-cdep',
      type: 'cash_deposit',
      walletId: 'cash-in-hand',
      sourceKind: 'wallet',
      paymentMode: 'cash',
      amount: 10000,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-22',
      timestamp: 100,
    },
    // Agent cash_in on due: principal 2000 -> due (NOT 2008!), commission 8 -> cash
    {
      id: 'tx-cin-due',
      type: 'cash_in',
      walletId: 'bkash-agent',
      sourceKind: 'wallet',
      paymentMode: 'online',
      amount: 2000,
      commission: 8,
      commissionTo: 'cash',
      isDue: true,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-22',
      timestamp: 200,
    },
    // Due collected via cash (500) and online bkash-agent (300)
    {
      id: 'tx-dcol-cash',
      type: 'due_collected',
      walletId: 'cash-in-hand',
      sourceKind: 'wallet',
      paymentMode: 'cash',
      amount: 500,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-22',
      timestamp: 300,
    },
    {
      id: 'tx-dcol-online',
      type: 'due_collected',
      walletId: 'bkash-agent',
      sourceKind: 'wallet',
      paymentMode: 'online',
      amount: 300,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-22',
      timestamp: 400,
    },
    // Shop expense (mirrored in expensesLog below — must NOT double count)
    {
      id: 'tx-exp',
      type: 'expense',
      walletId: 'cash-in-hand',
      sourceKind: 'wallet',
      paymentMode: 'cash',
      amount: 100,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-22',
      timestamp: 500,
    },
    // Mobile recharge from SIM
    {
      id: 'tx-rech',
      type: 'recharge',
      walletId: 'sim-gp',
      sourceKind: 'recharge_number',
      paymentMode: 'online',
      amount: 200,
      commission: 0,
      commissionTo: 'cash',
      isDue: false,
      b2bPaymentMode: 'cash',
      dateStr: '2026-12-22',
      timestamp: 600,
    },
  ];

  const loads: RechargeLoadRecord[] = [
    {
      id: 'load-1',
      rechargeNumberId: 'sim-gp',
      rechargeLabel: 'GP লোড সিম',
      rechargePhone: '01700000001',
      operator: 'gp',
      amount: 500,
      dateStr: '2026-12-22',
      timestamp: 550,
    },
  ];

  const mirroredCashDeposits: CashDepositRecord[] = [
    {
      id: 'cdep-1',
      linkedTransactionId: 'tx-cdep',
      amount: 10000,
      previousCashBalance: 0,
      newCashBalance: 10000,
      date: '2026-12-22',
      dateStr: '2026-12-22',
      timestamp: 100,
    },
  ];
  const mirroredExpenses: ExpenseRecord[] = [
    {
      id: 'exp-tx-exp',
      linkedTransactionId: 'tx-exp',
      amount: 100,
      sourceWalletId: 'cash-in-hand',
      sourceWalletName: 'নগদ ক্যাশ',
      isFromCash: true,
      dateStr: '2026-12-22',
      timestamp: 500,
    },
  ];
  const mirroredDues: DueRecord[] = [
    {
      id: 'due-1',
      linkedTransactionId: 'tx-cin-due',
      kind: 'receivable',
      personName: 'কাস্টমার',
      totalAmount: 2000,
      paidAmount: 0,
      status: 'open',
      dateStr: '2026-12-22',
      timestamp: 200,
    },
  ];

  const summary = computeDailySummary(
    '2026-12-22',
    wallets,
    txs,
    0,
    0,
    sims,
    loads,
    banks,
    {
      cashDeposits: mirroredCashDeposits,
      expensesLog: mirroredExpenses,
      dues: mirroredDues,
    }
  );

  // Zero double-counting assertions
  assert.equal(summary.totalCashDeposit, 10000);
  assert.equal(summary.totalExpenses, 100);
  assert.equal(summary.totalNewDueGiven, 2000); // principal only, commission excluded
  assert.equal(summary.totalDueCollectedCash, 500);
  assert.equal(summary.totalDueCollectedOnline, 300);
  assert.equal(summary.totalDueCollected, 800);
  assert.equal(summary.totalRecharge, 200);
  assert.equal(summary.totalRechargeLoad, 500);
  assert.equal(summary.totalCommission, 8);
  assert.equal(summary.netProfit, -92); // 8 - 100
  assert.equal(summary.totalReceivableEnd, 1200); // 2000 - 500 - 300
  assert.equal(summary.capitalDifference, 0);

  // Per-account opening + added - deducted === closing invariants
  for (const bd of summary.walletBreakdowns) {
    assert.equal(
      Math.round((bd.openingBalance + bd.totalAdded - bd.totalDeducted) * 100) / 100,
      bd.closingBalance
    );
  }
  for (const rbd of summary.rechargeBreakdowns) {
    assert.equal(
      Math.round((rbd.openingBalance + rbd.totalAdded - rbd.totalDeducted) * 100) / 100,
      rbd.closingBalance
    );
  }
  for (const bbd of summary.bankBreakdowns) {
    assert.equal(
      Math.round((bbd.openingBalance + bbd.depositTotal - bbd.withdrawTotal) * 100) / 100,
      bbd.closingBalance
    );
  }

  // SIM closing balance check: 1000 + 500 load - 200 recharge = 1300
  assert.equal(summary.rechargeBreakdowns[0].closingBalance, 1300);
  assert.equal(summary.totalRechargeClosing, 1300);

  // WhatsApp report sync checks
  const wa = generateWhatsAppSummaryText(summary, 'এম.এস বিসমিল্লাহ ট্রেডার্স', 'bn');
  assert.match(wa, /মোট লেনদেন সামারি/);
  assert.match(wa, /বাকি, দেনা ও খরচ সামারি/);
  assert.match(wa, /ফ্লেক্সিলোড সিম ব্যালেন্স/);
  assert.match(wa, /ব্যাংক অ্যাকাউন্ট ব্যালেন্স/);
  assert.match(wa, /সঠিক \(Matched\)/);
  assert.doesNotMatch(wa, /NaN|undefined/);
});

test('formatDateTimeDhaka renders Asia/Dhaka date and time accurately across UTC midnight', () => {
  // 2026-12-22T18:22:00Z === 2026-12-23 12:22 AM in Asia/Dhaka (UTC+6)
  const ts = Date.parse('2026-12-22T18:22:00Z');
  const bn = formatDateTimeDhaka(ts, 'bn');
  const en = formatDateTimeDhaka(ts, 'en');
  assert.equal(bn, '২৩ ডিসেম্বর ২০২৬, ১২:২২ AM');
  assert.equal(en, '23 ডিসেম্বর 2026, 12:22 AM');
  assert.equal(formatDateTimeDhaka(null, 'bn'), '');
  assert.equal(formatDateTimeDhaka(undefined, 'bn'), '');
});

test('validateAdminUpdateInput normalizes Bangla digits in PINs and phone numbers', () => {
  const res = validateAdminUpdateInput({
    currentPin: '১২৩৪৫৬৭৮',
    phone: '০১৭১১-২২৩৩৪৪',
    newPin: '৮৭৬৫৪৩২১',
    confirmNewPin: '87654321',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.currentPin, '12345678');
    assert.equal(res.phone, '01711223344');
    assert.equal(res.newPin, '87654321');
  }

  const mismatch = validateAdminUpdateInput({
    currentPin: '12345678',
    phone: '01711223344',
    newPin: '11223344',
    confirmNewPin: '99887766',
  });
  assert.equal(mismatch.ok, false);
});

test('buildAllDataExportPayload filters by Asia/Dhaka date, creates Bengali sheets and UTF-8 BOM CSV', () => {
  const wallets = createDefaultWallets();
  const baseInput = {
    transactions: [
      {
        id: 'tx-1',
        type: 'cash_in' as const,
        walletId: wallets[0].id,
        amount: 1000,
        commission: 4,
        commissionTo: 'wallet' as const,
        isDue: false,
        customerName: 'করিম',
        customerPhone: '01700000001',
        b2bPaymentMode: 'cash' as const,
        dateStr: '2026-12-20',
        timestamp: Date.parse('2026-12-20T06:00:00Z'),
      },
      {
        id: 'tx-2',
        type: 'bank_deposit' as const,
        walletId: 'bank-1',
        bankId: 'bank-1',
        bankName: 'ইসলামী ব্যাংক',
        sourceKind: 'bank_account' as const,
        amount: 5000,
        commission: 0,
        commissionTo: 'cash' as const,
        isDue: false,
        b2bPaymentMode: 'cash' as const,
        dateStr: '2026-12-23',
        timestamp: Date.parse('2026-12-23T06:00:00Z'),
      },
    ],
    rechargeLoads: [
      {
        id: 'rl-1',
        rechargeNumberId: 'sim-1',
        rechargeLabel: 'GP Flexiload',
        rechargePhone: '01711000001',
        operator: 'gp' as const,
        amount: 500,
        dateStr: '2026-12-23',
        timestamp: Date.parse('2026-12-23T07:00:00Z'),
      },
    ],
    dues: [],
    dueCollections: [],
    expensesLog: [
      {
        id: 'ex-1',
        expenseTitle: 'বিদ্যুৎ বিল',
        amount: 300,
        sourceWalletId: 'cash-in-hand',
        sourceWalletName: 'নগদ ক্যাশ',
        isFromCash: true,
        paymentMode: 'cash' as const,
        dateStr: '2026-12-23',
        timestamp: Date.parse('2026-12-23T08:00:00Z'),
      },
    ],
    debtPayments: [],
    cashWithdrawals: [],
    cashDeposits: [],
    wallets,
    rechargeNumbers: [],
    bankAccounts: [],
  };

  const singleDay = buildAllDataExportPayload({
    ...baseInput,
    mode: 'range',
    format: 'xlsx',
    fromDate: '2026-12-23',
    toDate: '2026-12-23',
  });
  assert.equal(singleDay.filename, 'MS_Bismillah_Traders_2026-12-23.xlsx');
  assert.equal(singleDay.totalRows, 3); // bank_deposit + recharge_load + expense
  assert.ok(singleDay.sheets.some((s) => s.name === 'ব্যাংক লেনদেন' && s.rows.length === 1));
  assert.ok(singleDay.sheets.some((s) => s.name === 'রিচার্জ লোড' && s.rows.length === 1));
  assert.ok(singleDay.sheets.some((s) => s.name === 'দোকানের খরচ' && s.rows.length === 1));

  const allCsv = buildAllDataExportPayload({
    ...baseInput,
    mode: 'all',
    format: 'csv',
  });
  assert.equal(allCsv.filename, 'MS_Bismillah_Traders_All_Data.csv');
  assert.ok(allCsv.csvContent.startsWith('\uFEFF'));
  assert.ok(allCsv.csvContent.includes('ক্যাটাগরি / ধরন'));
  assert.ok(allCsv.csvContent.includes('ইসলামী ব্যাংক'));
  assert.ok(allCsv.csvContent.includes('বিদ্যুৎ বিল'));

  const emptyRange = buildAllDataExportPayload({
    ...baseInput,
    mode: 'range',
    format: 'csv',
    fromDate: '2025-01-01',
    toDate: '2025-01-02',
  });
  assert.equal(emptyRange.totalRows, 0);
  assert.equal(emptyRange.filename, 'MS_Bismillah_Traders_2025-01-01_to_2025-01-02.csv');
});




