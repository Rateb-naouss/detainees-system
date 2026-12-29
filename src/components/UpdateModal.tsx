import React, { useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ExternalLink,
  Settings2,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  UpdateCheckResult,
  UpdateEnvironmentInfo,
  UpdateProgressEvent,
} from '../types/electron';

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdateAvailabilityChange?: (hasUpdate: boolean) => void;
}

function formatDateArabic(iso?: string): string {
  if (!iso) return 'غير معروف';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatSizeMB(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  onUpdateAvailabilityChange,
}) => {
  const isElectron = Boolean(window.electronAPI?.isElectron);

  const [envInfo, setEnvInfo] = useState<UpdateEnvironmentInfo | null>(null);
  const [repoInput, setRepoInput] = useState('');
  const [isEditingRepo, setIsEditingRepo] = useState(false);
  const [repoNotice, setRepoNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  const [isChecking, setIsChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);

  const [isUpdating, setIsUpdating] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);

  // Load environment metadata & subscribe to download progress
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    const loadEnv = async () => {
      try {
        if (isElectron && window.electronAPI) {
          const info = await window.electronAPI.getUpdateEnv();
          if (!mounted) return;
          setEnvInfo(info);
          setRepoInput(info.repo || '');
          setIsEditingRepo(!info.repo);
          if (info.repo) {
            runCheck(info.repo);
          }
        } else {
          const res = await fetch('/api/update/info');
          const data = (await res.json()) as UpdateEnvironmentInfo & { success?: boolean };
          if (!mounted) return;
          setEnvInfo(data);
          setRepoInput(data.repo || '');
          setIsEditingRepo(!data.repo);
          if (data.repo) {
            runCheck(data.repo);
          }
        }
      } catch {
        // Ignore initial load error; user can retry manually
      }
    };

    loadEnv();

    const unsubscribe =
      isElectron && window.electronAPI
        ? window.electronAPI.onUpdateProgress((evt) => {
            if (!mounted) return;
            setProgress(evt);
            if (evt.stage === 'error' || evt.stage === 'cancelled') {
              setIsUpdating(false);
            }
          })
        : undefined;

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isElectron]);

  if (!isOpen) return null;

  const runCheck = async (overrideRepo?: string) => {
    setIsChecking(true);
    setProgress(null);
    try {
      let result: UpdateCheckResult;
      if (isElectron && window.electronAPI) {
        result = await window.electronAPI.checkForUpdates(overrideRepo);
      } else {
        const res = await fetch('/api/update/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repo: overrideRepo || undefined }),
        });
        result = (await res.json()) as UpdateCheckResult;
      }
      setCheckResult(result);
      onUpdateAvailabilityChange?.(Boolean(result.success && result.hasUpdate));
    } catch (err) {
      setCheckResult({
        success: false,
        hasUpdate: false,
        repo: overrideRepo || envInfo?.repo || '',
        current: envInfo?.current || {
          version: '1.0.0',
          repo: '',
          commitSha: '',
          shortSha: '',
          branch: '',
          tagName: '',
          isTag: false,
          builtAt: '',
        },
        error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم GitHub',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setIsChecking(false);
    }
  };

  const handleSaveRepo = async () => {
    setRepoNotice(null);
    try {
      if (isElectron && window.electronAPI) {
        const res = await window.electronAPI.saveUpdateRepo(repoInput);
        if (!res.success) {
          setRepoNotice({ text: res.error || 'صيغة المستودع غير صالحة', isError: true });
          return;
        }
        setEnvInfo((prev) => (prev ? { ...prev, repo: res.repo } : prev));
        setRepoInput(res.repo);
        setIsEditingRepo(false);
        setRepoNotice({ text: 'تم حفظ رابط مستودع GitHub بنجاح' });
        if (res.repo) {
          runCheck(res.repo);
        }
      } else {
        const res = await fetch('/api/update/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repo: repoInput }),
        });
        const data = (await res.json()) as { success: boolean; repo?: string; error?: string };
        if (!data.success) {
          setRepoNotice({ text: data.error || 'صيغة المستودع غير صالحة', isError: true });
          return;
        }
        const savedRepo = data.repo || '';
        setEnvInfo((prev) => (prev ? { ...prev, repo: savedRepo } : prev));
        setRepoInput(savedRepo);
        setIsEditingRepo(false);
        setRepoNotice({ text: 'تم حفظ رابط مستودع GitHub بنجاح' });
        if (savedRepo) {
          runCheck(savedRepo);
        }
      }
    } catch {
      setRepoNotice({ text: 'حدث خطأ أثناء حفظ إعدادات المستودع', isError: true });
    }
  };

  const handleDownloadAndApply = async () => {
    if (!isElectron || !window.electronAPI) return;
    setIsUpdating(true);
    setProgress({ stage: 'checking', percent: 0, message: 'جاري بدء التحديث...' });

    const res = await window.electronAPI.downloadAndApplyUpdate();
    if (!res.success) {
      setIsUpdating(false);
      if (!res.cancelled && res.error) {
        setProgress({ stage: 'error', percent: 0, message: res.error });
      }
    }
  };

  const handleCancelDownload = async () => {
    if (isElectron && window.electronAPI) {
      await window.electronAPI.cancelUpdateDownload();
    }
    setIsUpdating(false);
  };

  const handleOpenExternal = (url?: string) => {
    if (!url) return;
    if (isElectron && window.electronAPI) {
      window.electronAPI.openExternalGitHubUrl(url);
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  const activeAsset =
    checkResult?.assetKind === 'portable'
      ? checkResult.latest?.portable || checkResult.latest?.setup
      : checkResult?.latest?.setup || checkResult?.latest?.portable;

  const currentMeta = checkResult?.current || envInfo?.current;
  const canSelfUpdate = Boolean(envInfo?.canSelfUpdate);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs no-print">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-l from-[#0f3f4a] via-[#145563] to-[#1b6978] text-white border-b-2 border-[#c9a86a]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-[#c9a86a]/50 flex items-center justify-center">
              <RefreshCw className={`w-5 h-5 text-[#f1deb5] ${isChecking || isUpdating ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">تحديث البرنامج عبر GitHub</h3>
              <p className="text-xs text-teal-100/90">
                فحص التحديثات الجديدة وتثبيتها تلقائياً مع الحفاظ الكامل على البيانات
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isUpdating}
            className="p-1.5 text-teal-100 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer disabled:opacity-40"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Current Version Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">الإصدار المثبّت حالياً:</span>
              <span className="font-bold text-slate-900 tabular-nums">
                v{currentMeta?.version || '1.0.0'}
                {currentMeta?.shortSha ? ` (${currentMeta.shortSha})` : ''}
              </span>
            </div>
            {currentMeta?.builtAt && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">تاريخ البناء الحالي:</span>
                <span className="text-slate-700 tabular-nums">{formatDateArabic(currentMeta.builtAt)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">نوع النسخة:</span>
              <span className="font-semibold text-[#145563]">
                {envInfo?.mode === 'portable'
                  ? 'نسخة محمولة (Portable .exe)'
                  : envInfo?.mode === 'nsis'
                  ? 'نسخة مثبّتة على Windows (Setup)'
                  : 'وضع المتصفح / التطوير'}
              </span>
            </div>

            {/* Repository Row */}
            <div className="pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">مستودع GitHub:</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-800 font-semibold truncate tabular-nums" dir="ltr">
                    {envInfo?.repo || 'غير محدد'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingRepo((prev) => !prev);
                      setRepoNotice(null);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 hover:bg-slate-300 text-slate-700 text-[11px] font-semibold transition cursor-pointer shrink-0"
                  >
                    <Settings2 className="w-3 h-3" />
                    <span>{isEditingRepo ? 'إخفاء' : 'تغيير'}</span>
                  </button>
                </div>
              </div>

              {isEditingRepo && (
                <div className="mt-2.5 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      placeholder="username/repository"
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-[#145563]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveRepo}
                      className="px-3.5 py-2 rounded-lg bg-[#145563] hover:bg-[#0f3f4a] text-white text-xs font-bold transition cursor-pointer shrink-0"
                    >
                      حفظ
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    أدخل اسم المستودع بصيغة <span dir="ltr" className="font-semibold">owner/repo</span> أو رابط GitHub الكامل. يتم تعبئته تلقائياً في نسخ GitHub Actions.
                  </p>
                  {repoNotice && (
                    <div
                      className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg ${
                        repoNotice.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {repoNotice.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Data preservation guarantee */}
          <div className="flex items-start gap-2.5 bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              تبقى جميع البيانات والصور المسجلة (<span className="font-bold">detainees.db</span> و{' '}
              <span className="font-bold">uploads/photos</span>) محفوظة بالكامل عند التحديث، ويُنشأ تلقائياً نسخة احتياطية قبل إعادة التشغيل.
            </p>
          </div>

          {/* Checking State */}
          {isChecking && (
            <div className="flex items-center justify-center gap-2.5 py-5 text-sm font-semibold text-[#145563]">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>جاري التحقق من آخر التحديثات على GitHub...</span>
            </div>
          )}

          {/* Check Result */}
          {!isChecking && checkResult && (
            <>
              {!checkResult.success && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span className="font-semibold leading-relaxed">{checkResult.error}</span>
                  </div>
                  {checkResult.releasePageUrl && (
                    <button
                      type="button"
                      onClick={() => handleOpenExternal(checkResult.releasePageUrl)}
                      className="inline-flex items-center gap-1.5 text-amber-800 hover:underline font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>فتح صفحة الإصدارات على GitHub</span>
                    </button>
                  )}
                </div>
              )}

              {checkResult.success && !checkResult.hasUpdate && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-emerald-900 text-sm">أنت تستخدم أحدث إصدار متاح</p>
                    <p className="text-emerald-800">{checkResult.reason}</p>
                    {checkResult.latest?.builtAt && (
                      <p className="text-emerald-700/90 tabular-nums">
                        آخر بناء على GitHub: {formatDateArabic(checkResult.latest.builtAt)}
                        {checkResult.latest.shortSha ? ` (${checkResult.latest.shortSha})` : ''}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {checkResult.success && checkResult.hasUpdate && checkResult.latest && (
                <div className="bg-teal-50 border-2 border-[#145563]/30 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#0f3f4a]">
                        يتوفر تحديث جديد جاهز للتنزيل!
                      </p>
                      <p className="text-xs text-[#145563] mt-0.5 tabular-nums font-semibold">
                        الإصدار v{checkResult.latest.version}
                        {checkResult.latest.shortSha ? ` • ${checkResult.latest.shortSha}` : ''}
                        {activeAsset?.size ? ` • ${formatSizeMB(activeAsset.size)}` : ''}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#c9a86a] text-[#0c2f38] text-[11px] font-bold shrink-0">
                      جديد
                    </span>
                  </div>

                  {checkResult.latest.notes && (
                    <div className="bg-white/80 border border-teal-200/80 rounded-lg p-2.5 text-xs text-slate-700">
                      <span className="font-bold text-slate-900 block mb-0.5">آخر تعديل:</span>
                      <span>{checkResult.latest.notes}</span>
                    </div>
                  )}

                  {checkResult.latest.builtAt && (
                    <p className="text-[11px] text-slate-600 tabular-nums">
                      تاريخ البناء: {formatDateArabic(checkResult.latest.builtAt)}
                    </p>
                  )}

                  {/* Progress bar during download/install */}
                  {progress && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className={progress.stage === 'error' ? 'text-red-700' : 'text-[#0f3f4a]'}>
                          {progress.message}
                        </span>
                        {progress.stage === 'downloading' && (
                          <span className="tabular-nums text-[#145563]">{progress.percent}%</span>
                        )}
                      </div>
                      {(progress.stage === 'downloading' ||
                        progress.stage === 'verifying' ||
                        progress.stage === 'backing_up' ||
                        progress.stage === 'installing' ||
                        progress.stage === 'done') && (
                        <div className="w-full h-2.5 bg-teal-200/70 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-l from-[#0f3f4a] to-[#1b6978] transition-all duration-200"
                            style={{ width: `${Math.max(4, progress.percent)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Update Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canSelfUpdate ? (
                      <>
                        {!isUpdating ? (
                          <button
                            id="apply-update-now-btn"
                            type="button"
                            onClick={handleDownloadAndApply}
                            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#0f3f4a] to-[#1b6978] hover:from-[#0c333c] hover:to-[#145563] text-white text-xs font-bold shadow-sm transition cursor-pointer"
                          >
                            <Download className="w-4 h-4 text-[#f1deb5]" />
                            <span>تحميل وتثبيت التحديث وإعادة التشغيل</span>
                          </button>
                        ) : (
                          progress?.stage === 'downloading' && (
                            <button
                              type="button"
                              onClick={handleCancelDownload}
                              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition cursor-pointer"
                            >
                              <span>إلغاء التنزيل</span>
                            </button>
                          )
                        )}
                      </>
                    ) : (
                      <div className="w-full space-y-2">
                        <p className="text-[11px] text-slate-600">
                          التثبيت وإعادة التشغيل التلقائي يعملان داخل تطبيق Windows المثبّت أو المحمول (.exe). يمكنك تنزيل التحديث مباشرة:
                        </p>
                        {checkResult.downloadUrl && (
                          <button
                            type="button"
                            onClick={() => handleOpenExternal(checkResult.downloadUrl)}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#145563] hover:bg-[#0f3f4a] text-white text-xs font-bold transition cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            <span>تحميل ملف التحديث ({activeAsset?.fileName || 'Setup.exe'})</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <button
              id="check-updates-btn"
              type="button"
              onClick={() => runCheck()}
              disabled={isChecking || isUpdating || !envInfo?.repo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c9a86a] hover:bg-[#d6b87d] disabled:opacity-50 text-[#0c2f38] text-xs font-bold transition cursor-pointer"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
              <span>التحقق من وجود تحديثات</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={isUpdating}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
