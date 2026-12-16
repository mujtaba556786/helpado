
import React, { useState, useEffect } from 'react';
import { ICONS } from '../constants';
import { apiService } from '../services/api';
import { t } from '../i18n';

export const NAV_ITEMS = [
  { id: 'dashboard', label: t.nav.dashboard, icon: ICONS.Dashboard },
  { id: 'users', label: t.nav.users, icon: ICONS.Users },
  { id: 'reviews', label: t.nav.reviews, icon: ICONS.Reviews },
  { id: 'trust-safety', label: t.nav.trustSafety, icon: ICONS.Shield },
  { id: 'feedback', label: t.nav.feedback, icon: ICONS.Chat },
  { id: 'bookings', label: t.nav.bookings, icon: ICONS.Bookings },
  { id: 'audit', label: t.nav.audit, icon: ICONS.Shield },
  { id: 'revenue', label: t.nav.revenue, icon: ICONS.Analytics },
];

export const navLabel = (id: string) => (NAV_ITEMS.find(i => i.id === id) || NAV_ITEMS[0]).label;

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  // Was a hardcoded green "Live Gateway" pulse that stayed green while the API
  // was down. Now polls /api/health; null = still checking.
  const [healthy, setHealthy] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => apiService.getHealth().then(ok => { if (alive) setHealthy(ok); });
    check();
    const t = setInterval(check, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // Admin only. The panel used to carry a second, customer/provider marketplace
  // (Find Services, My Inquiries, Worker Dashboard) inherited from the template
  // it started life as. It duplicated the real UI5 app, was reachable only after
  // typing the admin password, and its screens called endpoints with no token —
  // so they broke outright once the API started verifying one.
  // The Users page was labelled "Moderation Queue" and the bookings list
  // "Audit Log", so the highlight looked wrong. Labels now come from one map
  // (NAV_ITEMS), which the page header uses too.
  const menuItems = NAV_ITEMS;

  return (
    <aside className="w-16 lg:w-64 shrink-0 bg-slate-900 text-slate-300 flex flex-col h-full shadow-2xl z-20">
      <div className="p-3 lg:p-6 flex-1 overflow-y-auto">
        <div className="flex items-center space-x-2 mb-10">
          <img
            src="/admin/logo.png"
            alt=""
            className="w-10 h-10 rounded-xl shadow-lg shadow-[#4FB584]/20"
          />
          <div className="hidden lg:block">
            <span className="text-xl font-black text-white tracking-tighter italic block leading-none">Helpado</span>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em]">{t.nav.consoleBadge}</span>
          </div>
        </div>

        <nav className="space-y-1.5" aria-label={t.nav.mainNav}>
          <p className="hidden lg:block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3 ml-4">{t.nav.workspace}</p>
          {menuItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-current={activeTab === item.id ? 'page' : undefined}
              // White on #4FB584 was 2.6:1 (fails WCAG AA); #2F855A is 4.6:1.
              className={`w-full flex items-center justify-center lg:justify-start space-x-0 lg:space-x-3 px-2 lg:px-4 py-3 rounded-xl transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ${
                activeTab === item.id
                  ? 'bg-[#2F855A] text-white shadow-xl shadow-[#2F855A]/20'
                  : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
              <item.icon aria-hidden="true" className={`w-5 h-5 ${activeTab === item.id ? 'text-white' : 'text-slate-300'}`} />
              <span className="hidden lg:inline font-semibold text-sm">{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="p-3 lg:p-6 border-t border-slate-800 bg-slate-900/50">
        <div className="bg-slate-800/40 rounded-xl p-2 lg:p-4 border border-slate-700/50 flex justify-center lg:block" title={t.nav.apiStatus} role="status"
             aria-label={`${t.nav.apiStatus}: ${healthy === null ? t.nav.checking : healthy ? t.nav.online : t.nav.unreachable}`}>
          <p className="hidden lg:block text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-2">{t.nav.apiStatus}</p>
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 rounded-full ${
              healthy === null ? 'bg-slate-500'
              : healthy ? 'bg-emerald-500 animate-pulse'
              : 'bg-red-500'
            }`}></div>
            <span className="hidden lg:inline text-xs font-bold text-slate-300">
              {healthy === null ? t.nav.checking : healthy ? t.nav.online : t.nav.unreachable}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
