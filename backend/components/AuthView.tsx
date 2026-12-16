
import React, { useState } from 'react';
import { apiService } from '../services/api';
import { User, UserRole, UserStatus } from '../types';
import { t } from '../i18n';

interface AuthViewProps {
  onLogin: (user: User) => void;
}

// The panel has one shared admin login, not per-person accounts.
export const ADMIN_USER: User = {
  id: 'admin',
  name: t.auth.adminName,
  email: 'admin',
  role: UserRole.ADMIN,
  status: UserStatus.ACTIVE,
  onboarded: true,
  createdAt: new Date().toISOString(),
  avatar: '',
  provider: 'Email'
};

const AuthView: React.FC<AuthViewProps> = ({ onLogin }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setLoading(true);

    const ok = await apiService.adminLogin(password);

    if (ok) {
      onLogin(ADMIN_USER);
    } else {
      setError(t.auth.failed);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 relative overflow-hidden font-sans">
      {/* Dynamic Background */}
      <div className="absolute top-0 left-0 w-full h-full opacity-20 pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-indigo-600 rounded-full blur-[160px] animate-pulse"></div>
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-emerald-600 rounded-full blur-[160px] animate-pulse" ></div>
      </div>

      <div className="w-full max-w-md bg-white rounded-[3.5rem] shadow-[0_32px_64px_-12px_rgba(0,0,0,0.5)] overflow-hidden relative z-10 animate-in zoom-in duration-700">
        <div className="p-12 text-center">
          <img
            src="/admin/logo.png"
            alt=""
            className="w-24 h-24 rounded-[2.5rem] mx-auto mb-10 shadow-2xl shadow-[#4FB584]/30 transform -rotate-6 hover:rotate-0 transition-transform duration-500"
          />

          <div className="space-y-8 animate-in slide-in-from-bottom-6">
              <div>
                <h2 className="text-4xl font-black text-slate-900 tracking-tighter italic">Helpado</h2>
                <p className="text-slate-600 font-bold uppercase tracking-[0.2em] text-[10px] mt-2">{t.auth.subtitle}</p>
              </div>

              <form onSubmit={(e) => handleLogin(e)} className="space-y-5">
                <div className="space-y-2 text-left">
                  <label htmlFor="admin-password" className="text-[10px] font-black text-slate-600 uppercase tracking-widest ml-6">{t.auth.password}</label>
                  <input
                    id="admin-password"
                    type="password"
                    autoComplete="current-password"
                    aria-invalid={!!error}
                    aria-describedby={error ? "admin-login-error" : undefined}
                    placeholder="••••••••"
                    autoFocus
                    className="w-full px-8 py-5 bg-slate-50 border border-slate-100 rounded-3xl outline-none focus:ring-4 focus:ring-[#4FB584]/20 focus:border-[#4FB584] font-bold transition-all"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                </div>

                {error && (
                  <p id="admin-login-error" role="alert" className="text-red-700 text-xs font-bold text-left ml-6">{error}</p>
                )}

                <button
                  disabled={loading || !password}
                  type="submit"
                  className="w-full py-5 bg-slate-900 text-white rounded-[2rem] font-black shadow-2xl hover:bg-black hover:scale-[1.02] active:scale-95 transition-all mt-4 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2F855A]"
                >
                  {loading ? t.auth.signingIn : t.auth.signIn}
                </button>
              </form>
          </div>
        </div>
      </div>
      
      {/* Footer Branding */}
      <div className="absolute bottom-8 text-center w-full z-10">
        <p className="text-slate-400 font-black uppercase tracking-[0.4em] text-[9px]">{t.auth.footer}</p>
      </div>
    </div>
  );
};

export default AuthView;
