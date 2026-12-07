import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, emailToInviteId } from '../lib/validation';
import type { Employee, EmployeeInvite, EmployeeRole } from '../types/pos';

const BOOTSTRAP_ADMIN_EMAIL = 'barbiebarn77@gmail.com';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  employee: Employee | null;
  employeeLoaded: boolean;
  pendingInvite: EmployeeInvite | null;
  effectiveRole: EmployeeRole | null;
  isAdmin: boolean;
  isManagerOrAdmin: boolean;
  isActiveEmployee: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  requestEmployeeAccess: (displayName: string, storeId: string) => Promise<void>;
  claimInvite: (invite: EmployeeInvite) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [employeeLoaded, setEmployeeLoaded] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<EmployeeInvite | null>(null);
  const [hasAdminMarker, setHasAdminMarker] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setEmployee(null);
        setEmployeeLoaded(false);
        setPendingInvite(null);
        setHasAdminMarker(false);
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;
  const emailLower = user?.email?.toLowerCase() ?? null;
  const emailVerified = user?.emailVerified ?? false;
  const isBootstrappedAdmin = Boolean(
    user && emailVerified && emailLower === BOOTSTRAP_ADMIN_EMAIL
  );

  // Subscribe to current user's employee doc and admin marker
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const empPath = `employees/${uid}`;
    const unsubEmp = onSnapshot(
      doc(db, 'employees', uid),
      (snap) => {
        setEmployee(snap.exists() ? (snap.data() as Employee) : null);
        setEmployeeLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, empPath);
      }
    );

    const adminPath = `admins/${uid}`;
    const unsubAdmin = onSnapshot(
      doc(db, 'admins', uid),
      (snap) => {
        setHasAdminMarker(snap.exists());
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, adminPath);
      }
    );

    return () => {
      unsubEmp();
      unsubAdmin();
    };
  }, [authReady, uid, emailVerified]);

  // Check if the signed-in user has a pre-authorized invite
  useEffect(() => {
    if (!authReady || !uid || !emailLower || !emailVerified || (employee && employee.status === 'active')) {
      setPendingInvite(null);
      return;
    }

    const invitesQuery = query(
      collection(db, 'employeeInvites'),
      where('email', '==', emailLower),
      limit(5)
    );

    const unsubInvite = onSnapshot(
      invitesQuery,
      (snap) => {
        const invited = snap.docs
          .map((d) => d.data() as EmployeeInvite)
          .find((inv) => inv.status === 'invited');
        setPendingInvite(invited ?? null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'employeeInvites');
      }
    );

    return unsubInvite;
  }, [authReady, uid, emailLower, emailVerified, employee]);

  const isAdmin = Boolean(
    isBootstrappedAdmin ||
      hasAdminMarker ||
      (employee?.status === 'active' && employee?.role === 'admin')
  );

  const isManagerOrAdmin = Boolean(
    isAdmin || (employee?.status === 'active' && employee?.role === 'manager')
  );

  const isActiveEmployee = Boolean(
    isBootstrappedAdmin || hasAdminMarker || employee?.status === 'active'
  );

  const effectiveRole: EmployeeRole | null = isAdmin
    ? 'admin'
    : employee?.status === 'active'
    ? employee.role
    : null;

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to sign in with Google.';
      setAuthError(msg);
    }
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const requestEmployeeAccess = async (displayName: string, storeId: string) => {
    if (!user || !user.email) return;
    const path = `employees/${user.uid}`;
    try {
      await setDoc(doc(db, 'employees', user.uid), {
        uid: user.uid,
        displayName: clampString(displayName || user.displayName || 'Store Associate', 80),
        email: clampString(user.email, 120),
        role: isBootstrappedAdmin ? 'admin' : 'cashier',
        storeId: clampString(storeId || 'store_downtown', 64),
        status: isBootstrappedAdmin ? 'active' : 'pending',
        badgeCode: `EMP-${user.uid.slice(0, 4).toUpperCase()}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const claimInvite = async (invite: EmployeeInvite) => {
    if (!user || !user.email) return;
    const expectedInviteId = emailToInviteId(user.email);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'employees', user.uid), {
        uid: user.uid,
        displayName: clampString(user.displayName || invite.displayName, 80),
        email: clampString(user.email, 120),
        role: invite.role,
        storeId: invite.storeId,
        status: 'active',
        badgeCode: `EMP-${user.uid.slice(0, 4).toUpperCase()}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'employeeInvites', expectedInviteId), {
        status: 'claimed',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `employees/${user.uid}`);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        employee,
        employeeLoaded,
        pendingInvite,
        effectiveRole,
        isAdmin,
        isManagerOrAdmin,
        isActiveEmployee,
        authError,
        signInWithGoogle,
        logout,
        requestEmployeeAccess,
        claimInvite,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
