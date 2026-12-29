import React from 'react';
import { Database, Calendar, RefreshCw } from 'lucide-react';
import isfLogo from '../assets/images/isf_logo_1790025317319.jpg';

interface NavbarProps {
  onOpenBackupModal: () => void;
  onOpenUpdateModal: () => void;
  hasUpdateAvailable?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenBackupModal,
  onOpenUpdateModal,
  hasUpdateAvailable = false,
}) => {
  const currentDateStr = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  return (
    <header
      id="main-navbar"
      className="bg-gradient-to-l from-[#0f3f4a] via-[#145563] to-[#1b6978] text-white border-b-2 border-[#c9a86a] shadow-md no-print sticky top-0 z-30"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-[5.25rem] py-3 gap-4">
          {/* Brand & Emblem */}
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-white p-1.5 shadow-md ring-2 ring-[#c9a86a]/60 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={isfLogo}
                alt="شعار قوى الأمن الداخلي"
                className="w-full h-full object-contain"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/assets/isf_logo.jpg';
                }}
              />
            </div>

            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                قوى الأمن الداخلي - مركز القيادة والتحكم
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs text-teal-100/90">
                <span className="font-semibold text-[#f1deb5]">
                  سجلات الموقوفين في النظارات
                </span>
                <span className="hidden sm:inline text-white/30">•</span>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-teal-50/90">
                  <Calendar className="w-3.5 h-3.5 text-[#e6c98e]" />
                  {currentDateStr}
                </span>
              </div>
            </div>
          </div>

          {/* Right Toolbar */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              id="update-app-btn"
              onClick={onOpenUpdateModal}
              className="relative inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-[#c9a86a]/50 text-white text-sm font-bold shadow-sm transition cursor-pointer"
              title="التحقق من تحديثات البرنامج عبر GitHub"
            >
              <RefreshCw className="w-4 h-4 text-[#f1deb5]" />
              <span className="hidden sm:inline">تحديث البرنامج</span>
              {hasUpdateAvailable && (
                <span
                  className="absolute -top-1 -left-1 w-3 h-3 rounded-full bg-[#f59e0b] ring-2 ring-[#0f3f4a] animate-pulse"
                  aria-label="يتوفر تحديث جديد"
                />
              )}
            </button>

            <button
              id="backup-restore-btn"
              onClick={onOpenBackupModal}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#c9a86a] hover:bg-[#d6b87d] text-[#0c2f38] text-sm font-bold shadow-sm transition cursor-pointer"
              title="إدارة قاعدة بيانات SQLite والنسخ الاحتياطي"
            >
              <Database className="w-4 h-4" />
              <span className="hidden md:inline">قاعدة البيانات (detainees.db)</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
