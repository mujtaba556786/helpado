import React from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { DashboardStats } from '../types';

interface TrafficPerformanceViewProps {
  stats: DashboardStats;
}

const TrafficPerformanceView: React.FC<TrafficPerformanceViewProps> = ({ stats }) => {
  // No impressions yet → 0%, not "NaN%".
  const ctr = stats.adImpressions > 0 ? ((stats.adClicks / stats.adImpressions) * 100).toFixed(2) : '0.00';

  return (
    <div className="space-y-8 animate-in fade-in duration-700">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <MetricCard title="Total Impressions" value={stats.adImpressions.toLocaleString()} subtitle="Content Visibility" color="bg-indigo-600" />
        <MetricCard title="Engagement Rate" value={`${ctr}%`} subtitle="CTR (Interactions vs Impressions)" color="bg-emerald-600" />
      </div>

      <div>
        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm">
          <h3 className="text-xl font-black text-slate-900 mb-6 italic">Interaction Volume</h3>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.engagementData}>
                <defs>
                  <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11, fontWeight: 700}} />
                <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11, fontWeight: 700}} />
                <Tooltip 
                   contentStyle={{backgroundColor: '#fff', borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)'}} 
                />
                <Area type="monotone" dataKey="value" stroke="#4f46e5" strokeWidth={4} fillOpacity={1} fill="url(#colorValue)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>
    </div>
  );
};

const MetricCard = ({ title, value, subtitle, color }: any) => (
  <div className={`${color} p-8 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden group`}>
    <p className="text-[10px] font-black uppercase tracking-widest text-white/60 mb-1">{title}</p>
    <h4 className="text-4xl font-black mb-2 tracking-tighter">{value}</h4>
    <p className="text-xs font-bold text-white/40">{subtitle}</p>
    <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-700"></div>
  </div>
);

export default TrafficPerformanceView;
