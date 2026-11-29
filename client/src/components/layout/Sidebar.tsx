import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { AppPage } from '@pump/shared';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  page?: AppPage;
}

const navItems: NavItem[] = [
  {to:'/',label:'Today’s Work',icon:'M3 10l9-7 9 7v10a1 1 0 01-1 1h-5v-7H9v7H4a1 1 0 01-1-1z'},
  { to: '/payments', label: 'Payment Collector', icon: 'M17 9V7a5 5 0 00-10 0v2a2 2 0 00-2 2v6a2 2 0 002 2h12a2 2 0 002-2v-6a2 2 0 00-2-2zM7 9V7a3 3 0 016 0v2H7z', page: 'payments' },
  { to: '/fuel-rates', label: 'Fuel Rates', icon: 'M12 8c-1.66 0-3 .9-3 2s1.34 2 3 2 3 .9 3 2-1.34 2-3 2m0-8V4m0 16v-2', page: 'fuel-rates' },
  { to: '/contractors', label: 'Contractors', icon: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-1.13a4 4 0 10-4-4 4 4 0 004 4z', page: 'contractors' },
  { to: '/products', label: 'Product Sales', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', page: 'products' },
  { to: '/expenses', label: 'Expenses', icon: 'M9 7h6m-6 4h6m-6 4h4m-6 5a2 2 0 01-2-2V5a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H4z', page: 'expenses' },
  { to: '/iocl', label: 'IOCL Inventory', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6', page: 'iocl' },
  { to: '/reports', label: 'Reports', icon: 'M4 19V5m0 14h16M8 15v-4m4 4V7m4 8V9', page: 'reports' },
  { to: '/users', label: 'User Management', icon: 'M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2m6-10a4 4 0 100-8 4 4 0 000 8zm7-3h6m-3-3v6', page: 'users' },
];

export default function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, logout, hasPageAccess } = useAuth();
  const visibleItems = navItems.filter((item) => (!item.page || hasPageAccess(item.page)));

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-64 bg-ink-900 text-ink-100 flex-col shrink-0 h-screen sticky top-0">
        <div className="px-6 py-5 border-b border-ink-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600 text-white font-bold text-lg shadow-lg">
              P
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Pump System</h1>
              <p className="text-xs text-ink-400">Cloud Edition</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to==='/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-600 text-white'
                    : 'text-ink-300 hover:bg-ink-800 hover:text-white'
                }`
              }
            >
              <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
              </svg>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="px-6 py-4 border-t border-ink-800">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm text-white truncate">{user?.name}</p>
              <p className="text-xs text-ink-400 capitalize">{user?.role}</p>
            </div>
            <button onClick={logout} className="text-xs text-ink-300 hover:text-white">Logout</button>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 bg-ink-900 text-ink-100 flex flex-col h-screen transition-transform duration-300 md:hidden ${
          open ? 'translate-x-0 visible' : '-translate-x-full invisible'
        }`}
      >
        <div className="px-6 py-5 border-b border-ink-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600 text-white font-bold text-lg">
              P
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Pump System</h1>
              <p className="text-xs text-ink-400">Cloud Edition</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-ink-400 hover:text-white">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" onClick={onClose}>
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to==='/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-600 text-white'
                    : 'text-ink-300 hover:bg-ink-800 hover:text-white'
                }`
              }
            >
              <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
              </svg>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="px-6 py-4 border-t border-ink-800">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm text-white truncate">{user?.name}</p>
              <p className="text-xs text-ink-400 capitalize">{user?.role}</p>
            </div>
            <button onClick={logout} className="text-xs text-ink-300 hover:text-white">Logout</button>
          </div>
        </div>
      </aside>
    </>
  );
}
