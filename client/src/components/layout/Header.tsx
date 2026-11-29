import { useLocation } from 'react-router-dom';
import { useCurrentShift } from '../../hooks';

const pageTitles: Record<string, string> = {
  '/': 'Today’s Work',
  '/payments': 'Payment Collector',
  '/fuel-rates': 'Fuel Rate Management',
  '/contractors': 'Contractor Management',
  '/products': 'Product Sales',
  '/expenses': 'Expense Tracker',
  '/iocl': 'IOCL Inventory Management',
  '/reports': 'Operations Reports',
};

export default function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const location = useLocation();
  const { data: shift, isError } = useCurrentShift();
  const title = pageTitles[location.pathname] || (location.pathname.startsWith('/contractors/')?'Contractor Account':'Pump System');

  return (
    <header className="sticky top-0 z-20 bg-white border-b border-ink-200 px-4 sm:px-6 lg:px-8 py-3 sm:py-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {/* Hamburger - mobile only */}
          <button
            onClick={onMenuClick}
            className="md:hidden p-2 -ml-2 rounded-lg text-ink-600 hover:bg-ink-100 transition-colors"
            aria-label="Open menu"
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-ink-900 truncate">{title}</h2>
            <p className="text-xs sm:text-sm text-ink-500 mt-0.5 hidden sm:block">Operational day: 6:00 AM–6:00 AM IST</p>
          </div>
        </div>
        <div className="rounded-xl border border-brand-200 bg-brand-50 px-3 sm:px-4 py-2 text-right shrink-0">
          <p className="text-[10px] sm:text-xs font-medium uppercase tracking-wide text-brand-700">Operational date · IST</p>
          {shift ? (
            <div><p className="mt-1 text-sm font-bold text-ink-900">{shift.shiftDate}</p><p className="mt-1 text-xs font-semibold text-brand-800">{shift.shiftName} shift · {shift.shiftName==='Day'?'6 AM–6 PM':'6 PM–6 AM'}</p></div>
          ) : (
            <p className={`mt-1 text-sm font-medium ${isError ? 'text-red-600' : 'text-ink-500'}`}>
              {isError ? 'Unavailable' : 'Loading…'}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}
