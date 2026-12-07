import React, { useState } from 'react';
import { Lock, LogIn, LogOut, ShieldCheck, Store as StoreIcon, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEFAULT_STORE_OPTIONS = [
  { id: 'store_downtown', label: 'Downtown Flagship (STR-01)' },
  { id: 'store_northside', label: 'Northside Market (STR-02)' },
  { id: 'store_harbor', label: 'Harbor Fresh (STR-03)' },
];

export function LoginPortal() {
  const {
    user,
    authReady,
    employee,
    employeeLoaded,
    pendingInvite,
    authError,
    signInWithGoogle,
    logout,
    requestEmployeeAccess,
    claimInvite,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [storeId, setStoreId] = useState('store_downtown');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="h-5 w-32 bg-slate-200 rounded mb-4 animate-pulse" />
          <div className="h-4 w-64 bg-slate-100 rounded mb-6 animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  const handleClaimInvite = async () => {
    if (!pendingInvite) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await claimInvite(pendingInvite);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to activate invite.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setActionError(null);
    try {
      await requestEmployeeAccess(displayName || user?.displayName || 'Store Associate', storeId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-6 md:p-10">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-8 pb-6 border-b border-slate-200">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Mercato POS
        </span>
        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
          Employee Operations Portal
        </span>
      </header>

      <main className="max-w-5xl w-full mx-auto my-auto py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center">
          <p className="text-xs font-medium text-emerald-700 mb-3">
            Multi-Store Grocery Operations
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-slate-900 mb-4 max-w-xl [text-wrap:balance]">
            Real-time register, batch expiration, and tax ledger control.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
            Sign in with your authorized employee account to access live store inventory, FEFO batch picking, sales reporting, and custom tax exports synchronized across all locations.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-slate-200">
            <div>
              <p className="text-sm font-semibold text-slate-900 mb-1">FEFO Batch Sync</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Automatic lot deduction prioritizing earliest valid expiration dates.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 mb-1">Custom Tax Export</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Category-level tax rules and downloadable CSV accounting ledgers.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 mb-1">Role Access Control</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Verified Admin, Manager, and Cashier permissions per terminal.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex items-center">
          <div className="w-full bg-white border border-slate-200 rounded-xl p-8">
            {!user ? (
              <div>
                <div className="flex items-center gap-2.5 text-slate-900 mb-2">
                  <Lock className="w-5 h-5 text-emerald-700 shrink-0" />
                  <h2 className="font-display text-xl font-semibold">Employee Sign In</h2>
                </div>
                <p className="text-sm text-slate-600 mb-6">
                  Authenticate with your verified Google workspace account to open your store terminal.
                </p>

                {authError && (
                  <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {authError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  Sign in with Google
                </button>
              </div>
            ) : !employeeLoaded ? (
              <div className="py-6 text-center">
                <p className="text-sm text-slate-600">Verifying employee credentials...</p>
              </div>
            ) : pendingInvite ? (
              <div>
                <div className="flex items-center gap-2.5 text-emerald-700 mb-2">
                  <UserCheck className="w-5 h-5 shrink-0" />
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    Invitation Ready
                  </h2>
                </div>
                <p className="text-sm text-slate-600 mb-5">
                  You have been pre-authorized as <strong className="text-slate-900">{pendingInvite.role}</strong> for store <span className="font-mono text-slate-900">{pendingInvite.storeId}</span>.
                </p>
                {actionError && (
                  <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {actionError}
                  </div>
                )}
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleClaimInvite}
                    className="w-full px-4 py-2.5 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {submitting ? 'Activating...' : 'Activate Employee Account'}
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full px-4 py-2 border border-slate-200 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : employee?.status === 'pending' ? (
              <div>
                <div className="flex items-center gap-2.5 text-amber-700 mb-2">
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    Access Pending Approval
                  </h2>
                </div>
                <p className="text-sm text-slate-600 mb-4">
                  Your employee profile for <span className="font-medium text-slate-900">{user.email}</span> is awaiting manager or administrator activation.
                </p>
                <div className="py-3 border-y border-slate-200 text-xs text-slate-600 space-y-1 mb-6">
                  <div>Badge Code: <span className="font-mono text-slate-900">{employee.badgeCode}</span></div>
                  <div>Requested Store: <span className="font-mono text-slate-900">{employee.storeId}</span></div>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            ) : employee?.status === 'suspended' ? (
              <div>
                <h2 className="font-display text-xl font-semibold text-red-700 mb-2">
                  Terminal Access Suspended
                </h2>
                <p className="text-sm text-slate-600 mb-6">
                  This employee account ({user.email}) is currently suspended. Contact your store administrator.
                </p>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestAccess} className="space-y-4">
                <div className="flex items-center gap-2.5 text-slate-900 mb-1">
                  <StoreIcon className="w-5 h-5 text-emerald-700 shrink-0" />
                  <h2 className="font-display text-xl font-semibold">Request Terminal Access</h2>
                </div>
                <p className="text-xs text-slate-600">
                  Signed in as <span className="font-medium text-slate-900">{user.email}</span>. Submit your store assignment for administrator approval.
                </p>

                {actionError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {actionError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Employee Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={user.displayName || 'e.g. Jordan Rivera'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Primary Store Location
                  </label>
                  <select
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {DEFAULT_STORE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {submitting ? 'Submitting...' : 'Submit Access Request'}
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Sign Out
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-6 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
        <span>Mercato Grocery Systems</span>
        <span>Verified Staff Authentication Required</span>
      </footer>
    </div>
  );
}
