import React, { useState } from 'react';
import {
  BarChart3,
  Calculator,
  CalendarClock,
  LogOut,
  Menu,
  Package,
  ShoppingCart,
  Store as StoreIcon,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PosDataProvider, usePosData } from './context/PosDataContext';
import { LoginPortal } from './components/LoginPortal';
import { PosTerminal } from './components/PosTerminal';
import { InventoryView } from './components/InventoryView';
import { BatchExpirationView } from './components/BatchExpirationView';
import { SalesReportView } from './components/SalesReportView';
import { TaxExportView } from './components/TaxExportView';
import { EmployeePortalView } from './components/EmployeePortalView';
import { seedStoreData } from './lib/seedData';
import type { AppView } from './types/pos';

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'pos', label: 'POS Register', icon: ShoppingCart },
  { id: 'inventory', label: 'Inventory Sync', icon: Package },
  { id: 'batches', label: 'Batches & Expiry', icon: CalendarClock },
  { id: 'reports', label: 'Sales Reports', icon: BarChart3 },
  { id: 'tax-export', label: 'Tax & Export', icon: Calculator },
  { id: 'employees', label: 'Staff & Stores', icon: Users },
];

function WorkspaceShell() {
  const { user, authReady, employee, effectiveRole, isActiveEmployee, isAdmin, logout } = useAuth();
  const {
    stores,
    activeStoreId,
    setActiveStoreId,
    dataLoading,
    lastSyncedAt,
  } = usePosData();

  const [activeView, setActiveView] = useState<AppView>('pos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  if (!authReady || !user || !isActiveEmployee) {
    return <LoginPortal />;
  }

  const handleSeed = async () => {
    setSeeding(true);
    setSeedError(null);
    try {
      await seedStoreData(user);
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : 'Unable to initialize store catalog.');
    } finally {
      setSeeding(false);
    }
  };

  const activeNavItem = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Mercato POS
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-600 space-y-1">
          <p className="font-medium text-slate-900 truncate">
            {employee?.displayName || user.displayName || user.email}
          </p>
          <p className="capitalize">
            {effectiveRole} · {lastSyncedAt ? `Synced ${lastSyncedAt.toLocaleTimeString()}` : 'Syncing'}
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">Mercato POS</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveView(id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 3-Zone Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base font-semibold text-slate-900 truncate whitespace-nowrap">
              {activeNavItem.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {stores.length > 0 && (
              <div className="flex items-center gap-2">
                <StoreIcon className="w-4 h-4 text-slate-500 hidden sm:block shrink-0" />
                <select
                  value={activeStoreId}
                  onChange={(e) => setActiveStoreId(e.target.value)}
                  aria-label="Active Store Location"
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 max-w-[200px]"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {dataLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
              <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-80 bg-slate-100 rounded animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
                <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
              </div>
            </div>
          ) : stores.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-xl mx-auto text-center space-y-4">
              <h2 className="font-display text-xl font-semibold text-slate-900">
                Initialize Multi-Store Grocery Workspace
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                No store locations or inventory batches have been created in your Firestore database yet.
                {isAdmin
                  ? ' Load the starter multi-store catalog, lot batches with expiration dates, and custom tax rules in one click.'
                  : ' Ask your store administrator to initialize the store catalog.'}
              </p>
              {seedError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 text-left">
                  {seedError}
                </div>
              )}
              {isAdmin && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeed}
                  className="px-5 py-2.5 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {seeding ? 'Syncing Stores & Batches...' : 'Initialize Multi-Store Catalog & Batches'}
                </button>
              )}
            </div>
          ) : (
            <>
              {activeView === 'pos' && <PosTerminal />}
              {activeView === 'inventory' && <InventoryView />}
              {activeView === 'batches' && <BatchExpirationView />}
              {activeView === 'reports' && <SalesReportView />}
              {activeView === 'tax-export' && <TaxExportView />}
              {activeView === 'employees' && <EmployeePortalView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PosDataProvider>
          <WorkspaceShell />
        </PosDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
