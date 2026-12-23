import { useState } from 'react';
import { X } from 'lucide-react';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { BankAccountModal } from './components/BankAccountModal';
import { CashDepositView } from './components/CashDepositView';
import { DashboardView } from './components/DashboardView';
import { DailySummaryView } from './components/DailySummaryView';
import { DuesAndExpensesView } from './components/DuesAndExpensesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryView } from './components/HistoryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OneTimeSetupScreen } from './components/OneTimeSetupScreen';
import { PinLockScreen } from './components/PinLockScreen';
import { RechargeNumberForm } from './components/RechargeNumberForm';
import { SettingsView } from './components/SettingsView';
import { TopNav } from './components/TopNav';
import { TransactionModal } from './components/TransactionModal';
import { WalletModal } from './components/WalletModal';
import { useShopLedger } from './hooks/useShopLedger';
import type {
  AppTab,
  BankAccount,
  PaymentSourceKind,
  RechargeNumber,
  TransactionType,
  Wallet,
} from './types/ledger';
import { getTodayDateStr } from './utils/format';
import { computeActiveDueTotals } from './utils/ledger';

function ShopAppContent() {
  const ledger = useShopLedger();
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalMode, setTxModalMode] = useState<'transaction' | 'recharge_load'>(
    'transaction'
  );
  const [presetType, setPresetType] = useState<TransactionType | undefined>(undefined);
  const [presetWalletId, setPresetWalletId] = useState<string | undefined>(undefined);
  const [presetSourceKind, setPresetSourceKind] = useState<PaymentSourceKind | undefined>(
    undefined
  );

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);

  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBankAccount, setEditingBankAccount] = useState<BankAccount | null>(null);

  const [simModalOpen, setSimModalOpen] = useState(false);
  const [editingSim, setEditingSim] = useState<RechargeNumber | null>(null);

  const openNewTransaction = (
    type?: TransactionType,
    walletId?: string,
    sourceKind?: PaymentSourceKind
  ) => {
    setTxModalMode('transaction');
    setPresetType(type);
    setPresetWalletId(walletId);
    setPresetSourceKind(sourceKind);
    setTxModalOpen(true);
    window.scrollTo({ top: 0 });
  };

  const openRechargeLoad = () => {
    setTxModalMode('recharge_load');
    setPresetType(undefined);
    setPresetWalletId(undefined);
    setPresetSourceKind(undefined);
    setTxModalOpen(true);
    window.scrollTo({ top: 0 });
  };

  const openAddWallet = () => {
    setEditingWallet(null);
    setWalletModalOpen(true);
  };

  const openEditWallet = (wallet: Wallet) => {
    setEditingWallet(wallet);
    setWalletModalOpen(true);
  };

  const openAddBankAccount = () => {
    setEditingBankAccount(null);
    setBankModalOpen(true);
  };

  const openEditBankAccount = (bank: BankAccount) => {
    setEditingBankAccount(bank);
    setBankModalOpen(true);
  };

  const openAddRechargeNumber = () => {
    setEditingSim(null);
    setSimModalOpen(true);
  };

  const openEditRechargeNumber = (rn: RechargeNumber) => {
    setEditingSim(rn);
    setSimModalOpen(true);
  };

  if (
    (!ledger.authReady || ledger.adminCheckLoading) &&
    !ledger.isAuthenticated
  ) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-600">
          অ্যাডমিন স্ট্যাটাস ও সেশন যাচাই করা হচ্ছে...
        </p>
      </div>
    );
  }

  if (ledger.adminCheckError && !ledger.isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-center">
          <h1 className="text-lg font-bold text-slate-900">
            ফায়ারস্টোর সংযোগ যাচাই করা যায়নি
          </h1>
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            {ledger.adminCheckError}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            অনুগ্রহ করে Firebase Console-এ `firestore.rules` (admin/owner `allow get: if true;`) Publish করা আছে কিনা এবং ইন্টারনেট সংযোগ ঠিক আছে কিনা যাচাই করুন।
          </p>
          <button
            type="button"
            onClick={() => void ledger.refreshAdminOwner()}
            className="w-full h-11 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            পুনরায় চেষ্টা করুন
          </button>
        </div>
      </div>
    );
  }

  if (!ledger.isAuthenticated) {
    if (!ledger.adminOwner) {
      return <OneTimeSetupScreen onSetupComplete={ledger.handleSetupComplete} />;
    }
    return <AdminLoginScreen adminOwner={ledger.adminOwner} />;
  }

  if (ledger.isPinLocked) {
    return (
      <PinLockScreen
        onUnlock={ledger.unlockWithPin}
        onGoogleLogin={ledger.logout}
        userEmail={ledger.user?.email}
      />
    );
  }

  const sortedTransactions = [...ledger.transactions].sort(
    (a, b) => b.timestamp - a.timestamp
  );
  const activeDueTotals = computeActiveDueTotals(ledger.dues);
  const todayStr = getTodayDateStr();
  const todayDepositTotal = ledger.cashDeposits
    .filter((d) => (d.dateStr || d.date) === todayStr)
    .reduce((sum, d) => sum + (Number.isFinite(d.amount) ? d.amount : 0), 0);

  if (txModalOpen) {
    return (
      <TransactionModal
        wallets={ledger.wallets}
        rechargeNumbers={ledger.rechargeNumbers}
        bankAccounts={ledger.bankAccounts}
        liveBalances={ledger.liveBalances.walletBalances}
        rechargeBalances={ledger.liveBalances.rechargeBalances}
        bankBalances={ledger.liveBalances.bankBalances}
        cashBalance={ledger.liveBalances.cashBalance}
        numeralMode={ledger.settings.numeralMode}
        editingTx={null}
        initialType={presetType}
        initialMode={txModalMode}
        initialWalletId={presetWalletId}
        initialSourceKind={presetSourceKind}
        onSave={async (tx) => {
          await ledger.addOrUpdateTransaction(tx);
        }}
        onSaveRechargeNumber={ledger.saveRechargeNumber}
        onDeleteRechargeNumber={ledger.deleteRechargeNumber}
        onAddRechargeLoad={ledger.addRechargeLoad}
        onClose={() => {
          setTxModalOpen(false);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden box-border bg-linear-to-br from-slate-50 via-emerald-50/30 to-sky-50/40 text-slate-900 pb-20 sm:pb-24 lg:pb-8">
      <TopNav
        shopName={ledger.settings.shopName}
        activeTab={activeTab}
        showLogout={Boolean(ledger.user)}
        onSelectTab={setActiveTab}
        onOpenNewTransaction={() => openNewTransaction('cash_in')}
        onLogout={() => void ledger.logout()}
      />

      {ledger.cloudError && (
        <div
          role="alert"
          className="w-full max-w-none px-2 sm:px-5 lg:px-6 pt-2 sm:pt-4 no-print"
        >
          <div className="bg-red-50 border border-red-200 text-red-800 text-[11px] sm:text-xs rounded-xl px-2.5 py-2 sm:px-4 sm:py-2.5 break-words">
            {ledger.cloudError}
          </div>
        </div>
      )}

      <main className="w-full max-w-none px-2 py-2 sm:px-5 sm:py-6 lg:px-6 min-w-0">
        {ledger.cloudLoading && ledger.transactions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
            ডেটা লোড হচ্ছে...
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                shopName={ledger.settings.shopName}
                wallets={ledger.wallets}
                rechargeNumbers={ledger.rechargeNumbers}
                bankAccounts={ledger.bankAccounts}
                liveBalances={ledger.liveBalances}
                todaySummary={ledger.todaySummary}
                recentTransactions={sortedTransactions}
                numeralMode={ledger.settings.numeralMode}
                activeReceivable={activeDueTotals.totalReceivable}
                activePayable={activeDueTotals.totalPayable}
                onQuickTransaction={openNewTransaction}
                onOpenRechargeLoad={openRechargeLoad}
                onEditWallet={openEditWallet}
                onAddWallet={openAddWallet}
                onAddRechargeNumber={openAddRechargeNumber}
                onEditRechargeNumber={openEditRechargeNumber}
                onAddBankAccount={openAddBankAccount}
                onEditBankAccount={openEditBankAccount}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'cash_deposit' && (
              <CashDepositView
                cashBalance={ledger.liveBalances.cashBalance}
                todayDepositTotal={todayDepositTotal}
                cashDeposits={ledger.cashDeposits}
                numeralMode={ledger.settings.numeralMode}
                onDeposit={ledger.addCashDeposit}
              />
            )}

            {activeTab === 'summary' && (
              <DailySummaryView
                shopName={ledger.settings.shopName}
                wallets={ledger.wallets}
                bankAccounts={ledger.bankAccounts}
                transactions={ledger.transactions}
                reconciliations={ledger.reconciliations}
                numeralMode={ledger.settings.numeralMode}
                getSummaryForDate={ledger.getSummaryForDate}
                onSaveReconciliation={ledger.saveDailyReconciliation}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                wallets={ledger.wallets}
                rechargeNumbers={ledger.rechargeNumbers}
                bankAccounts={ledger.bankAccounts}
                transactions={sortedTransactions}
                rechargeLoads={ledger.rechargeLoads}
                dueCollections={ledger.dueCollections}
                expensesLog={ledger.expensesLog}
                debtPayments={ledger.debtPayments}
                cashWithdrawals={ledger.cashWithdrawals}
                numeralMode={ledger.settings.numeralMode}
              />
            )}

            {activeTab === 'dues' && (
              <DuesAndExpensesView
                dues={ledger.dues}
                dueCollections={ledger.dueCollections}
                expensesLog={ledger.expensesLog}
                debtPayments={ledger.debtPayments}
                cashWithdrawals={ledger.cashWithdrawals}
                rechargeNumbers={ledger.rechargeNumbers}
                rechargeLoads={ledger.rechargeLoads}
                wallets={ledger.wallets}
                bankAccounts={ledger.bankAccounts}
                transactions={sortedTransactions}
                liveBalances={ledger.liveBalances.walletBalances}
                rechargeBalances={ledger.liveBalances.rechargeBalances}
                bankBalances={ledger.liveBalances.bankBalances}
                cashBalance={ledger.liveBalances.cashBalance}
                totalReceivableLive={activeDueTotals.totalReceivable}
                totalPayableLive={activeDueTotals.totalPayable}
                numeralMode={ledger.settings.numeralMode}
                onSettleDue={ledger.settleDuePayment}
                onSaveRechargeNumber={ledger.saveRechargeNumber}
                onDeleteRechargeNumber={ledger.deleteRechargeNumber}
                onOpenRechargeLoad={openRechargeLoad}
                onQuickTransaction={(t) => openNewTransaction(t)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={ledger.settings}
                wallets={ledger.wallets}
                rechargeNumbers={ledger.rechargeNumbers}
                bankAccounts={ledger.bankAccounts}
                transactions={sortedTransactions}
                rechargeLoads={ledger.rechargeLoads}
                dues={ledger.dues}
                dueCollections={ledger.dueCollections}
                expensesLog={ledger.expensesLog}
                debtPayments={ledger.debtPayments}
                cashWithdrawals={ledger.cashWithdrawals}
                cashDeposits={ledger.cashDeposits}
                reconciliations={ledger.reconciliations}
                user={ledger.user}
                adminOwner={ledger.adminOwner}
                ownerPin={ledger.ownerPin}
                cloudError={ledger.cloudError}
                onUpdateSettings={ledger.updateSettings}
                onUpdateAdminSecurity={ledger.updateAdminSecurity}
                onOwnerPinSynced={ledger.setOwnerPin}
                onBiometricStatusChange={ledger.setAdminBiometricStatus}
                onOneTimeDataReset={ledger.performOneTimeDataReset}
                onAddWallet={openAddWallet}
                onEditWallet={openEditWallet}
                onSaveRechargeNumber={ledger.saveRechargeNumber}
                onDeleteRechargeNumber={ledger.deleteRechargeNumber}
                onRestoreBackup={ledger.restoreFromBackup}
                onLockNow={ledger.lockApp}
                onLogout={ledger.logout}
              />
            )}
          </>
        )}
      </main>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenNewTransaction={() => openNewTransaction('cash_in')}
      />

      {walletModalOpen && (
        <WalletModal
          wallet={editingWallet}
          onSave={async (w) => {
            await ledger.saveWallet(w);
          }}
          onClose={() => setWalletModalOpen(false)}
        />
      )}

      {bankModalOpen && (
        <BankAccountModal
          bankAccount={editingBankAccount}
          onSave={async (ba) => {
            await ledger.saveBankAccount(ba);
          }}
          onClose={() => setBankModalOpen(false)}
        />
      )}

      {simModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingSim ? 'রিচার্জ নম্বর এডিট করুন' : 'নতুন রিচার্জ নম্বর যোগ করুন'}
        >
          <div className="bg-white w-full max-w-[95vw] sm:max-w-md rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-sky-50/60">
              <h2 className="text-base font-bold text-slate-900">
                {editingSim ? 'রিচার্জ সিম / নম্বর এডিট করুন' : 'নতুন রিচার্জ নম্বর যোগ করুন'}
              </h2>
              <button
                type="button"
                onClick={() => setSimModalOpen(false)}
                aria-label="বন্ধ করুন"
                className="p-1.5 text-slate-500 hover:bg-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <RechargeNumberForm
                key={editingSim?.id ?? 'new-dashboard-sim'}
                initial={editingSim}
                numeralMode={ledger.settings.numeralMode}
                onSave={ledger.saveRechargeNumber}
                onSaved={() => setSimModalOpen(false)}
                onCancel={() => setSimModalOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ShopAppContent />
    </ErrorBoundary>
  );
}
