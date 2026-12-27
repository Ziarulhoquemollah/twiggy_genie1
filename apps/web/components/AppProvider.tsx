'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiFetch,
  getStoredToken,
  setStoredToken,
  type CartData,
  type UserProfile,
} from '@/lib/api';

interface AppContextValue {
  user: UserProfile | null;
  token: string | null;
  cart: CartData | null;
  loading: boolean;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  setSession: (token: string, user: UserProfile) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshCart: () => Promise<void>;
  setCartDirect: (cart: CartData) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const refreshCart = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setCart(null);
      return;
    }
    try {
      const data = await apiFetch<CartData>('/api/cart', { token: activeToken });
      setCart(data);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setToken(null);
      setCart(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me', { token: activeToken });
      setUser(data.user);
      setToken(activeToken);
      await refreshCart();
    } catch {
      setStoredToken(null);
      setUser(null);
      setToken(null);
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, [refreshCart]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const setSession = useCallback(
    (newToken: string, newUser: UserProfile) => {
      setStoredToken(newToken);
      setToken(newToken);
      setUser(newUser);
      void refreshCart();
    },
    [refreshCart],
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setCart(null);
    showToast('Signed out successfully.', 'info');
  }, [showToast]);

  return (
    <AppContext.Provider
      value={{
        user,
        token,
        cart,
        loading,
        toast,
        showToast,
        setSession,
        logout,
        refreshUser,
        refreshCart,
        setCartDirect: setCart,
      }}
    >
      {children}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm animate-bounce-once">
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ${
              toast.type === 'error'
                ? 'bg-red-600'
                : toast.type === 'success'
                  ? 'bg-emerald-600'
                  : 'bg-[#171717]'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
