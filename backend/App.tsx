
import React, { useState, useMemo, useEffect } from 'react';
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
import { t } from './i18n';
import AdRevenueView from './components/AdRevenueView';
import AuthView from './components/AuthView';
import FeedbackView from './components/FeedbackView';
import TrustSafetyView from './components/TrustSafety';

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [users, setUsers] = useState<User[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);
  const [includeTest, setIncludeTest] = useState(false);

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

  useEffect(() => {
    const loadData = async () => {
      const [u, b, st, rv] = await Promise.all([
        apiService.getUsers(),
        apiService.getBookings(),
        apiService.getStats(includeTest),
        apiService.getReviews()
      ]);
      setUsers(u);
      setBookings(b);
      setStats(st);
      setReviews(rv);
    };
    if (currentUser) loadData();
  }, [currentUser]);

  // Stats leave test/QA accounts out unless the admin asks for them.
  useEffect(() => {
    if (currentUser) apiService.getStats(includeTest).then(setStats);
  }, [includeTest]);

  const handleLogin = (user: User) => {
    setCurrentUser(user);
    setActiveTab('dashboard');
  };

  const renderContent = () => {
    if (!currentUser) return null;

    switch (activeTab) {
      case 'dashboard': return <DashboardView stats={stats} bookings={bookings} includeTest={includeTest} onIncludeTestChange={setIncludeTest} />;
      case 'users': return <UserManagementView users={users} setUsers={setUsers} />;
      case 'bookings': return <BookingManagementView bookings={bookings} setBookings={setBookings} />;
      case 'reviews': return <ReviewModerationView reviews={reviews} setReviews={setReviews} />;
      case 'trust-safety': return <TrustSafetyView />;
      case 'feedback': return <FeedbackView />;
      case 'revenue': return <AdRevenueView stats={stats} />;
      case 'audit': return <AuditLogView />;
      default: return <DashboardView stats={stats} bookings={bookings} includeTest={includeTest} onIncludeTestChange={setIncludeTest} />;
    }
  };

  if (checkingSession) return null;
  if (!currentUser) {
    return <AuthView onLogin={handleLogin} />;
  }

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden font-sans text-slate-900">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="flex-1 flex flex-col overflow-hidden relative">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 lg:px-8 sticky top-0 z-20 shadow-sm">
          <div className="flex items-center space-x-4 min-w-0">
            <h1 className="text-xl font-black text-slate-800 tracking-tight truncate">{navLabel(activeTab)}</h1>
            <div className="hidden sm:block px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-widest bg-[#4FB584]/10 text-[#2F855A]">
              {t.nav.consoleBadge}
            </div>
          </div>
          <div className="flex items-center space-x-3">
             <div className="hidden sm:flex flex-col items-end">
                <span className="text-sm font-bold text-slate-900 leading-none">{currentUser.name}</span>
                <span className="text-[10px] font-black text-[#2F855A] uppercase tracking-widest">{currentUser.email}</span>
             </div>
             <Avatar name={currentUser.name} src={currentUser.avatar} size="sm" />
             <button onClick={handleLogout} title={t.nav.signOut} aria-label={t.nav.signOut} className="ml-4 p-2 text-slate-400 hover:text-red-600 transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
             </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-4 lg:p-8 bg-[#fdfdfe]">
          {renderContent()}
        </div>
      </main>
    </div>
  );
};

export default App;
