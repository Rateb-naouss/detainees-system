import React, { useEffect, useState } from 'react';
import { X, Info, RefreshCw, Database, ChevronLeft } from 'lucide-react';
import isfLogo from '../assets/images/isf_logo_1790025317319.jpg';

interface AboutAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenUpdateModal: () => void;
  onOpenBackupModal: () => void;
  hasUpdateAvailable?: boolean;
}

export const AboutAppModal: React.FC<AboutAppModalProps> = ({
  isOpen,
  onClose,
  onOpenUpdateModal,
  onOpenBackupModal,
  hasUpdateAvailable = false,
}) => {
  const [appVersion, setAppVersion] = useState<string>('1.0.0');

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    if (window.electronAPI?.isElectron) {
      window.electronAPI
        .getAppInfo()
        .then((info) => {
          if (mounted && info?.version) setAppVersion(info.version);
        })
        .catch(() => {});
    } else {
      fetch('/api/update/info')
        .then((r) => r.json())
        .then((data) => {
          if (mounted && data?.current?.version) setAppVersion(String(data.current.version));
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs no-print">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-l from-[#0f3f4a] via-[#145563] to-[#1b6978] text-white border-b-2 border-[#c9a86a]">
          <div className="flex items-center gap-2.5">
            <Info className="w-5 h-5 text-[#f1deb5]" />
            <h3 className="text-base font-bold text-white">حول التطبيق</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-teal-100 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* App Identity */}
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 p-2 shadow-sm mb-3 flex items-center justify-center">
              <img
                src={isfLogo}
                alt="شعار قوى الأمن الداخلي"
                className="w-full h-full object-contain"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/assets/isf_logo.jpg';
                }}
              />
            </div>
            <h4 className="text-base font-extrabold text-slate-900">
              قوى الأمن الداخلي - مركز القيادة والتحكم
            </h4>
            <p className="text-xs font-semibold text-[#145563] mt-0.5">
              سجل الموقوفين في النظارات
            </p>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <span className="tabular-nums font-semibold">الإصدار v{appVersion}</span>
              <span>•</span>
              <span>تصميم الملازم الأول راتب نعوس</span>
            </div>
          </div>

          {/* Combined Actions */}
          <div className="space-y-3 pt-1">
            <button
              id="about-update-app-btn"
              type="button"
              onClick={() => {
                onClose();
                onOpenUpdateModal();
              }}
              className="w-full flex items-center justify-between p-4 rounded-xl border border-[#145563]/25 bg-teal-50/60 hover:bg-teal-50 hover:border-[#145563]/50 transition group cursor-pointer text-right"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-10 h-10 rounded-xl bg-gradient-to-l from-[#0f3f4a] to-[#1b6978] text-[#f1deb5] flex items-center justify-center shadow-xs shrink-0">
                  <RefreshCw className="w-5 h-5" />
                  {hasUpdateAvailable && (
                    <span
                      className="absolute -top-1 -left-1 w-3 h-3 rounded-full bg-[#f59e0b] ring-2 ring-white animate-pulse"
                      aria-label="يتوفر تحديث جديد"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">تحديث البرنامج</span>
                    {hasUpdateAvailable && (
                      <span className="px-2 py-0.5 rounded-full bg-[#c9a86a] text-[#0c2f38] text-[10px] font-bold">
                        متاح
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    التحقق من وجود تحديثات عبر GitHub وتثبيتها
                  </p>
                </div>
              </div>
              <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#145563] shrink-0" />
            </button>

            <button
              id="about-backup-restore-btn"
              type="button"
              onClick={() => {
                onClose();
                onOpenBackupModal();
              }}
              className="w-full flex items-center justify-between p-4 rounded-xl border border-[#c9a86a]/50 bg-[#faf5e8] hover:bg-[#f5ebd3] hover:border-[#c9a86a] transition group cursor-pointer text-right"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#c9a86a] text-[#0c2f38] flex items-center justify-center shadow-xs shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-sm font-bold text-slate-900 block">
                    قاعدة البيانات (detainees.db)
                  </span>
                  <p className="text-xs text-slate-600 mt-0.5">
                    النسخ الاحتياطي، الاسترجاع، واستيراد Excel
                  </p>
                </div>
              </div>
              <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#8c6d32] shrink-0" />
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
