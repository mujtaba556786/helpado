import React, { useState, useEffect, useCallback } from 'react';
import { apiService, EMPTY_STATS, checkAdminSession, adminLogout, setSessionExpiredHandler } from './services/api';
import { User, Booking, Review, DashboardStats } from './types';
import { ADMIN_USER } from './components/AuthView';
import DashboardView from './components/Dashboard';
import UserManagementView from './components/UserManagement';
import BookingManagementView from './components/BookingManagement';
import ReviewModerationView from './components/ReviewModeration';
import Sidebar, { navLabel } from './components/Sidebar';
import AuditLogView from './components/AuditLogView';
import Avatar from './components/Avatar';
import UserDetailDrawer from './components/UserDetailDrawer';
import { ToastProvider, btn } from './components/ui';
import { readIncludeTest, writeIncludeTest } from './components/kpi';
import { t, lang, LANGS, setLang, Lang } from './i18n';
import AdRevenueView from './components/AdRevenueView';
import AuthView from './components/AuthView';
import FeedbackView from './components/FeedbackView';
import TrustSafetyView from './components/TrustSafety';

type LoadState = 'loading' | 'ready' | 'error';

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [users, setUsers] = useState<User[]>([]);
  const [usersState, setUsersState] = useState<LoadState>('loading');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsState, setReviewsState] = useState<LoadState>('loading');
  const [checkingSession, setCheckingSession] = useState(true);
  // Test accounts are left out everywhere unless the admin opts in; the
  // choice is remembered in this browser.
  const [includeTest, setIncludeTestState] = useState<boolean>(readIncludeTest());
  const [drawerUser, setDrawerUser] = useState<string | null>(null);

  const setIncludeTest = (v: boolean) => { setIncludeTestState(v); writeIncludeTest(v); };

  // The session lives in an httpOnly cookie the page cannot read, so ask the
  // server whether it is still valid (survives reloads, ends after 8 hours).
  useEffect(() => {
    setSessionExpiredHandler(() => setCurrentUser(null));
    checkAdminSession().then(ok => {
      if (ok) setCurrentUser(ADMIN_USER);
      setCheckingSession(false);
    });
  }, []);

  const handleLogout = async () => {
    await adminLogout();
    setCurrentUser(null);
  };

  const loadUsers = useCallback(async () => {
    setUsersState('loading');
    const u = await apiService.loadUsers();
    setUsers(u || []);
    setUsersState(u ? 'ready' : 'error');
  }, []);

  const loadReviews = useCallback(async () => {
    setReviewsState('loading');
    const r = await apiService.loadReviews(includeTest);
    setReviews(r || []);
    setReviewsState(r ? 'ready' : 'error');
  }, [includeTest]);

  useEffect(() => {
    if (currentUser) loadUsers();
  }, [currentUser, loadUsers]);

  // Bookings and reviews follow the include-test toggle (server-side filter).
  useEffect(() => {
    if (!currentUser) return;
    loadReviews();
    apiService.getBookings(includeTest).then(setBookings);
  }, [currentUser, includeTest, loadReviews]);

  // Ad Performance still uses the legacy stats; same test-account rule.
  useEffect(() => {
    if (currentUser) apiService.getStats(includeTest).then(setStats);
  }, [currentUser, includeTest]);

  const handleLogin = (user: User) => {
    setCurrentUser(user);
    setActiveTab('dashboard');
  };

  const renderContent = () => {
    if (!currentUser) return null;
    switch (activeTab) {
      case 'users': return <UserManagementView users={users} setUsers={setUsers} state={usersState} onRetry={loadUsers}
                                               onOpenUser={setDrawerUser} includeTest={includeTest} />;
      case 'bookings': return <BookingManagementView bookings={bookings} setBookings={setBookings} />;
      case 'reviews': return <ReviewModerationView reviews={reviews} setReviews={setReviews} state={reviewsState} onRetry={loadReviews} />;
      case 'trust-safety': return <TrustSafetyView onOpenUser={setDrawerUser} />;
      case 'feedback': return <FeedbackView />;
      case 'revenue': return <AdRevenueView stats={stats} />;
      case 'audit': return <AuditLogView />;
      default: return <DashboardView bookings={bookings} includeTest={includeTest} onIncludeTestChange={setIncludeTest}
                                     onOpenUser={setDrawerUser} onGoBookings={() => setActiveTab('bookings')} />;
    }
  };

  if (checkingSession) return null;
  if (!currentUser) {
    return <ToastProvider><AuthView onLogin={handleLogin} /></ToastProvider>;
  }

  return (
    <ToastProvider>
    <div className="flex h-screen bg-slate-50 overflow-hidden font-sans text-slate-900">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[300] focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-semibold">
        {navLabel(activeTab)}
      </a>
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      <main id="main" className="flex-1 flex flex-col overflow-hidden relative min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between gap-3 px-4 lg:px-8 sticky top-0 z-20 shadow-sm">
          <div className="flex items-center space-x-4 min-w-0">
            <h1 className="text-xl font-black text-slate-800 tracking-tight truncate">{navLabel(activeTab)}</h1>
            <div className="hidden sm:block px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-widest bg-[#4FB584]/10 text-[#276749]">
              {t.nav.consoleBadge}
            </div>
          </div>
          <div className="flex items-center gap-3">
             <label className="sr-only" htmlFor="admin-lang">{t.common.language}</label>
             <select id="admin-lang" value={lang} onChange={e => setLang(e.target.value as Lang)}
                     className={`rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 ${btn.focus}`}>
               {LANGS.map(l => <option key={l} value={l}>{t.common.langName[l]}</option>)}
             </select>
             <div className="hidden md:flex flex-col items-end">
                <span className="text-sm font-bold text-slate-900 leading-none">{t.auth.adminName}</span>
             </div>
             <Avatar name={currentUser.name} src={currentUser.avatar} size="sm" />
             <button onClick={handleLogout} title={t.nav.signOut} aria-label={t.nav.signOut} className={`p-2 text-slate-600 hover:text-red-700 rounded-lg ${btn.focus}`}>
                <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
             </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-4 lg:p-8 bg-[#fdfdfe]">
          {renderContent()}
        </div>
      </main>
      {drawerUser && <UserDetailDrawer userId={drawerUser} onClose={() => setDrawerUser(null)} />}
    </div>
    </ToastProvider>
  );
};

export default App;
