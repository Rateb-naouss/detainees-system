import React from 'react';
import { Users, Building2, UserCheck, UserPlus } from 'lucide-react';
import { Detainee } from '../types';

interface StatsCardsProps {
  detainees: Detainee[];
  onOpenAddModal: () => void;
}

export const StatsCards: React.FC<StatsCardsProps> = ({ detainees, onOpenAddModal }) => {
  const total = detainees.length;

  // Active / Released / Transferred Status
  const currentlyDetained = detainees.filter(d => d.status === 'موقوف' || !d.status).length;
  const releasedCount = detainees.filter(d => d.status === 'أخلي سبيله').length;
  const transferredCount = detainees.filter(d => d.status === 'نقل الى سجن').length;

  // Males & Females
  const malesCount = detainees.filter(d => d.gender === 'ذكر').length;
  const femalesCount = detainees.filter(d => d.gender === 'أنثى').length;

  // Unique cells
  const uniqueCells = Array.from(new Set(detainees.map(d => d.detentionCell).filter(Boolean)));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 no-print">
      {/* Total & Current Status */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
            إجمالي السجلات والحالة
          </p>
          <div className="flex items-baseline gap-2">
            <h3 className="text-2xl font-bold text-slate-900">{total}</h3>
            <span className="text-xs text-slate-400">سجل</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-600"></span>
              {currentlyDetained} موقوف
            </span>
            <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
              {releasedCount} أخلي سبيله
            </span>
            {transferredCount > 0 && (
              <span className="inline-flex items-center gap-1 font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                {transferredCount} نُقل لسجن
              </span>
            )}
          </div>
        </div>
        <div className="w-12 h-12 rounded-xl bg-teal-50 text-[#145563] flex items-center justify-center shrink-0">
          <Users className="w-6 h-6" />
        </div>
      </div>

      {/* Gender Distribution */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
            توزيع الجنس
          </p>
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold text-slate-800">{malesCount} <span className="text-xs font-normal text-slate-500">ذكور</span></span>
            <span className="text-slate-300">|</span>
            <span className="text-xl font-bold text-slate-800">{femalesCount} <span className="text-xs font-normal text-slate-500">إناث</span></span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            نسبة الذكور {total > 0 ? Math.round((malesCount / total) * 100) : 0}%
          </p>
        </div>
        <div className="w-12 h-12 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center shrink-0">
          <UserCheck className="w-6 h-6" />
        </div>
      </div>

      {/* Active Cells */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
            النظارات المشغولة
          </p>
          <h3 className="text-2xl font-bold text-slate-800">{uniqueCells.length}</h3>
        </div>
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
          <Building2 className="w-6 h-6" />
        </div>
      </div>

      {/* Add New Detainee Action Button (replacing last 7 days card) */}
      <button
        id="add-detainee-btn"
        type="button"
        onClick={onOpenAddModal}
        className="group rounded-xl bg-gradient-to-l from-[#0f3f4a] to-[#1a6877] hover:from-[#124c59] hover:to-[#1f7889] text-white border border-[#c9a86a]/60 p-5 shadow-md hover:shadow-lg transition-all transform hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-between text-right cursor-pointer"
      >
        <div>
          <p className="text-xs font-semibold text-[#f1deb5] mb-1">
            تسجيل سجل جديد
          </p>
          <span className="text-lg font-extrabold text-white block leading-snug">
            إضافة موقوف جديد
          </span>
        </div>
        <div className="w-12 h-12 rounded-xl bg-white/15 group-hover:bg-[#c9a86a] group-hover:text-[#0f3f4a] text-white flex items-center justify-center transition-colors shrink-0 border border-white/20">
          <UserPlus className="w-6 h-6" />
        </div>
      </button>
    </div>
  );
};
