import React, { useState } from 'react';
import { Building2, Shield, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePosData } from '../context/PosDataContext';
import { EMPLOYEE_ROLES } from '../lib/validation';
import type { EmployeeRole, EmployeeStatus } from '../types/pos';

export function EmployeePortalView() {
  const { user, employee, effectiveRole, isAdmin } = useAuth();
  const {
    stores,
    employees,
    employeeInvites,
    createStore,
    updateEmployeeRecord,
    createEmployeeInvite,
  } = usePosData();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<EmployeeRole>('cashier');
  const [inviteStoreId, setInviteStoreId] = useState(stores[0]?.id || 'store_downtown');
  const [savingInvite, setSavingInvite] = useState(false);

  const [storeName, setStoreName] = useState('');
  const [storeCode, setStoreCode] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeTaxRate, setStoreTaxRate] = useState('8.25');
  const [savingStore, setSavingStore] = useState(false);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInvite(true);
    try {
      await createEmployeeInvite({
        email: inviteEmail,
        displayName: inviteName,
        role: inviteRole,
        storeId: inviteStoreId || stores[0]?.id || 'store_downtown',
      });
      setInviteEmail('');
      setInviteName('');
    } finally {
      setSavingInvite(false);
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStore(true);
    try {
      await createStore({
        name: storeName,
        code: storeCode,
        address: storeAddress,
        defaultTaxRate: Number(storeTaxRate) || 8.0,
      });
      setStoreName('');
      setStoreCode('');
      setStoreAddress('');
    } finally {
      setSavingStore(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Current Authenticated Session Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-sm">
            {(employee?.displayName || user?.displayName || 'EM').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {employee?.displayName || user?.displayName || 'Store Staff'}
            </h2>
            <p className="text-xs text-slate-500">
              {user?.email} · Role: <span className="font-medium text-slate-900 capitalize">{effectiveRole}</span> · Badge{' '}
              <span className="font-mono text-slate-900">{employee?.badgeCode || 'ADM-001'}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
          <Shield className="w-4 h-4" />
          Verified Employee Session
        </div>
      </div>

      {isAdmin && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Pre-Authorize Employee Invite */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <UserPlus className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display text-sm font-semibold">
                  Authorize New Employee
                </h3>
              </div>
              <form onSubmit={handleInviteSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Google Email
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={120}
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="associate@company.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      required
                      maxLength={80}
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as EmployeeRole)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {EMPLOYEE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Assigned Store
                    </label>
                    <select
                      value={inviteStoreId}
                      onChange={(e) => setInviteStoreId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingInvite}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {savingInvite ? 'Issuing Authorization...' : 'Issue Employee Authorization'}
                </button>
              </form>
            </div>

            {/* Add Store Location */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <Building2 className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display text-sm font-semibold">
                  Add Grocery Store Location
                </h3>
              </div>
              <form onSubmit={handleCreateStore} className="space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Store Name
                    </label>
                    <input
                      required
                      maxLength={80}
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="Westside Organic"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
                    <input
                      required
                      maxLength={16}
                      value={storeCode}
                      onChange={(e) => setStoreCode(e.target.value)}
                      placeholder="STR-04"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                    <input
                      required
                      maxLength={160}
                      value={storeAddress}
                      onChange={(e) => setStoreAddress(e.target.value)}
                      placeholder="950 Oak Grove Ave"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Tax (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      required
                      value={storeTaxRate}
                      onChange={(e) => setStoreTaxRate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingStore}
                  className="px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                >
                  {savingStore ? 'Adding Location...' : 'Add Store Location'}
                </button>
              </form>
            </div>
          </div>

          {/* Employee Directory & Access Approval */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-700" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Employee Roster & Terminal Permissions
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Badge</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Primary Store</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employees.map((emp) => (
                    <tr key={emp.uid}>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{emp.displayName}</p>
                        <p className="text-xs text-slate-500">{emp.email}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">
                        {emp.badgeCode}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={emp.role}
                          onChange={(e) =>
                            updateEmployeeRecord(emp.uid, {
                              displayName: emp.displayName,
                              role: e.target.value as EmployeeRole,
                              storeId: emp.storeId,
                              status: emp.status,
                              badgeCode: emp.badgeCode,
                            })
                          }
                          className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          {EMPLOYEE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={emp.storeId}
                          onChange={(e) =>
                            updateEmployeeRecord(emp.uid, {
                              displayName: emp.displayName,
                              role: emp.role,
                              storeId: e.target.value,
                              status: emp.status,
                              badgeCode: emp.badgeCode,
                            })
                          }
                          className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          {stores.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={emp.status}
                          onChange={(e) =>
                            updateEmployeeRecord(emp.uid, {
                              displayName: emp.displayName,
                              role: emp.role,
                              storeId: emp.storeId,
                              status: e.target.value as EmployeeStatus,
                              badgeCode: emp.badgeCode,
                            })
                          }
                          className={`px-2.5 py-1 text-xs border rounded-md bg-white font-medium ${
                            emp.status === 'active'
                              ? 'border-emerald-300 text-emerald-700'
                              : emp.status === 'pending'
                              ? 'border-amber-300 text-amber-700'
                              : 'border-red-300 text-red-700'
                          }`}
                        >
                          <option value="active">active</option>
                          <option value="pending">pending</option>
                          <option value="suspended">suspended</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pending Authorizations */}
          {employeeInvites.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Pre-Authorized Employee Invitations
                </h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {employeeInvites.map((inv) => (
                  <div key={inv.id} className="px-5 py-3 flex items-center justify-between">
                    <div>
                      <span className="font-medium text-slate-900">{inv.displayName}</span>
                      <span className="text-slate-500 ml-2">{inv.email}</span>
                    </div>
                    <div className="text-slate-700">
                      {inv.role} · {inv.storeId} ·{' '}
                      <span className={inv.status === 'claimed' ? 'text-emerald-700' : 'text-amber-700'}>
                        {inv.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
