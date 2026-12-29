import crypto from 'crypto';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { app } from 'electron';
import { getDataBaseDir, getDbPath, persistDB } from '../server/db.ts';
import {
  BuildMeta,
  UpdateCheckResult,
  UpdateProgressEvent,
  checkGitHubForUpdates,
  isAllowedGitHubUrl,
  normalizeGitHubRepo,
  readBuildMeta,
  readUpdateConfig,
  writeUpdateConfig,
} from '../server/updateCore.ts';

export type InstallMode = 'nsis' | 'portable' | 'dev';

export interface UpdateEnvironmentInfo {
  mode: InstallMode;
  canSelfUpdate: boolean;
  repo: string;
  current: BuildMeta;
  targetPath: string;
}

export class DesktopUpdater {
  private readonly currentDir: string;
  private readonly configPath: string;
  private activeRequest: ReturnType<typeof https.get> | null = null;
  private cancelled = false;
  private lastCheck: UpdateCheckResult | null = null;
  private isBusy = false;

  constructor(currentDir: string) {
    this.currentDir = currentDir;
    this.configPath = path.join(app.getPath('userData'), 'update-config.json');
  }

  public getInstallMode(): InstallMode {
    if (!app.isPackaged || process.platform !== 'win32') {
      return 'dev';
    }
    const portableExe = (process.env.PORTABLE_EXECUTABLE_FILE || '').trim();
    if (portableExe && fs.existsSync(portableExe)) {
      return 'portable';
    }
    return 'nsis';
  }

  public getBuildMeta(): BuildMeta {
    const candidates = [
      path.join(this.currentDir, 'build-meta.json'),
      path.join(app.getAppPath(), 'dist-electron', 'build-meta.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return readBuildMeta(candidate, app.getVersion());
      }
    }
    return readBuildMeta('', app.getVersion());
  }

  public getEffectiveRepo(): string {
    const saved = readUpdateConfig(this.configPath);
    if (saved.repo) return saved.repo;
    return this.getBuildMeta().repo;
  }

  public getEnvironmentInfo(): UpdateEnvironmentInfo {
    const mode = this.getInstallMode();
    const targetPath =
      mode === 'portable'
        ? (process.env.PORTABLE_EXECUTABLE_FILE || process.execPath).trim()
        : process.execPath;

    return {
      mode,
      canSelfUpdate: mode === 'nsis' || mode === 'portable',
      repo: this.getEffectiveRepo(),
      current: this.getBuildMeta(),
      targetPath,
    };
  }

  public saveRepo(rawRepo: string): { success: boolean; repo: string; error?: string } {
    const trimmed = (rawRepo || '').trim();
    if (!trimmed) {
      writeUpdateConfig(this.configPath, { repo: '' });
      this.lastCheck = null;
      return { success: true, repo: this.getBuildMeta().repo };
    }

    const normalized = normalizeGitHubRepo(trimmed);
    if (!normalized) {
      return {
        success: false,
        repo: this.getEffectiveRepo(),
        error: 'صيغة المستودع غير صحيحة. مثال: username/repository',
      };
    }

    writeUpdateConfig(this.configPath, { repo: normalized });
    this.lastCheck = null;
    return { success: true, repo: normalized };
  }

  public async checkForUpdates(repoOverride?: string): Promise<UpdateCheckResult> {
    const mode = this.getInstallMode();
    const repo = repoOverride ? normalizeGitHubRepo(repoOverride) : this.getEffectiveRepo();
    const current = this.getBuildMeta();

    const result = await checkGitHubForUpdates({
      repo,
      current,
      preferredKind: mode === 'portable' ? 'portable' : 'setup',
    });

    this.lastCheck = result;
    return result;
  }

  public cancelDownload(): void {
    this.cancelled = true;
    if (this.activeRequest) {
      this.activeRequest.destroy();
      this.activeRequest = null;
    }
  }

  private createPreUpdateBackup(): string {
    try {
      persistDB();
      const dbPath = getDbPath();
      if (!fs.existsSync(dbPath)) {
        return '';
      }

      const backupDir = path.join(getDataBaseDir(), 'backups');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }

      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = path.join(backupDir, `detainees-pre-update-${stamp}.db`);
      fs.copyFileSync(dbPath, backupPath);

      // Keep only the latest 3 pre-update backups to avoid wasting disk space
      const existing = fs
        .readdirSync(backupDir)
        .filter((name) => name.startsWith('detainees-pre-update-') && name.endsWith('.db'))
        .sort()
        .reverse();

      for (const oldFile of existing.slice(3)) {
        try {
          fs.unlinkSync(path.join(backupDir, oldFile));
        } catch {
          // Ignore cleanup errors
        }
      }

      return backupPath;
    } catch (err) {
      console.error('[Updater] Pre-update backup failed:', err);
      return '';
    }
  }

  private downloadFile(
    url: string,
    destPath: string,
    expectedSize: number,
    onProgress: (event: UpdateProgressEvent) => void,
    redirectsLeft = 8
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.cancelled) {
        reject(new Error('CANCELLED'));
        return;
      }

      if (!isAllowedGitHubUrl(url)) {
        reject(new Error('تم رفض رابط تحميل غير موثوق خارج GitHub'));
        return;
      }

      const req = https.get(
        url,
        {
          headers: {
            'User-Agent': 'ISF-Detainees-Registry-Updater/1.0',
            Accept: 'application/octet-stream',
          },
          timeout: 60000,
        },
        (res) => {
          const status = res.statusCode || 0;
          const location = res.headers.location;

          if ([301, 302, 303, 307, 308].includes(status) && location) {
            res.resume();
            if (redirectsLeft <= 0) {
              reject(new Error('تجاوز عدد تحويلات رابط التحميل'));
              return;
            }
            const nextUrl = new URL(location, url).toString();
            this.downloadFile(nextUrl, destPath, expectedSize, onProgress, redirectsLeft - 1)
              .then(resolve)
              .catch(reject);
            return;
          }

          if (status < 200 || status >= 300) {
            res.resume();
            reject(new Error(`فشل تنزيل التحديث من GitHub (رمز ${status})`));
            return;
          }

          const totalBytes = Number(res.headers['content-length']) || expectedSize || 0;
          let downloadedBytes = 0;
          let lastEmitTime = 0;

          const dir = path.dirname(destPath);
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }

          const fileStream = fs.createWriteStream(destPath);
          let settled = false;

          const fail = (err: Error) => {
            if (settled) return;
            settled = true;
            fileStream.destroy();
            try {
              if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
            } catch {
              // Ignore cleanup errors
            }
            reject(err);
          };

          res.on('data', (chunk: Buffer) => {
            if (this.cancelled) {
              req.destroy();
              fail(new Error('CANCELLED'));
              return;
            }
            downloadedBytes += chunk.length;
            const now = Date.now();
            if (now - lastEmitTime > 120 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
              lastEmitTime = now;
              const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
              onProgress({
                stage: 'downloading',
                percent,
                downloadedBytes,
                totalBytes,
                message:
                  totalBytes > 0
                    ? `جاري تنزيل التحديث... ${(downloadedBytes / 1048576).toFixed(1)} / ${(totalBytes / 1048576).toFixed(1)} MB`
                    : `جاري تنزيل التحديث... ${(downloadedBytes / 1048576).toFixed(1)} MB`,
              });
            }
          });

          res.pipe(fileStream);

          fileStream.on('finish', () => {
            if (settled) return;
            settled = true;
            fileStream.close(() => resolve());
          });

          fileStream.on('error', (err) => fail(err));
          res.on('error', (err) => fail(err));
        }
      );

      this.activeRequest = req;

      req.on('timeout', () => {
        req.destroy(new Error('انتهت مهلة تنزيل التحديث، تحقق من اتصال الإنترنت'));
      });

      req.on('error', (err) => {
        if (this.cancelled) {
          reject(new Error('CANCELLED'));
        } else {
          reject(err);
        }
      });
    });
  }

  private computeSha256(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
      stream.on('error', reject);
    });
  }

  private writeWindowsHelperScript(helperDir: string, config: {
    pid: number;
    mode: 'nsis' | 'portable';
    installerPath: string;
    targetPath: string;
    appExePath: string;
    logPath: string;
  }): { scriptPath: string } {
    const configFile = path.join(helperDir, 'apply-update.json');
    const scriptPath = path.join(helperDir, 'apply-update.ps1');

    fs.writeFileSync(configFile, JSON.stringify(config, null, 2), 'utf8');

    // No interpolated paths in PowerShell — reads UTF-8 JSON to safely handle Arabic & spaces
    const psScript = [
      `$ErrorActionPreference = 'Stop'`,
      `$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path`,
      `$cfgPath = Join-Path $scriptDir 'apply-update.json'`,
      `$cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json`,
      `function Write-UpdateLog($msg) {`,
      `  try {`,
      `    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"`,
      `    Add-Content -LiteralPath $cfg.logPath -Value $line -Encoding UTF8`,
      `  } catch {}`,
      `}`,
      `Write-UpdateLog "Starting update (mode=$($cfg.mode), pid=$($cfg.pid))"`,
      `# Wait for running application to exit cleanly`,
      `for ($i = 0; $i -lt 100; $i++) {`,
      `  $proc = Get-Process -Id $cfg.pid -ErrorAction SilentlyContinue`,
      `  if (-not $proc) { break }`,
      `  Start-Sleep -Milliseconds 300`,
      `}`,
      `Start-Sleep -Milliseconds 600`,
      `try {`,
      `  if ($cfg.mode -eq 'portable') {`,
      `    $tempTarget = "$($cfg.targetPath).new"`,
      `    $replaced = $false`,
      `    for ($attempt = 1; $attempt -le 20; $attempt++) {`,
      `      try {`,
      `        Copy-Item -LiteralPath $cfg.installerPath -Destination $tempTarget -Force`,
      `        Move-Item -LiteralPath $tempTarget -Destination $cfg.targetPath -Force`,
      `        $replaced = $true`,
      `        break`,
      `      } catch {`,
      `        Write-UpdateLog "Portable replace attempt $attempt failed: $($_.Exception.Message)"`,
      `        Start-Sleep -Milliseconds 500`,
      `      }`,
      `    }`,
      `    if (-not $replaced) {`,
      `      throw "Failed to replace portable executable."`,
      `    }`,
      `    Write-UpdateLog "Portable executable updated successfully. Relaunching..."`,
      `    Start-Process -FilePath $cfg.targetPath`,
      `  } else {`,
      `    Write-UpdateLog "Running silent NSIS installer: $($cfg.installerPath)"`,
      `    $installer = Start-Process -FilePath $cfg.installerPath -ArgumentList '/S' -Wait -PassThru`,
      `    Write-UpdateLog "NSIS installer exited with code $($installer.ExitCode)"`,
      `    Start-Sleep -Seconds 1`,
      `    if (Test-Path -LiteralPath $cfg.appExePath) {`,
      `      Write-UpdateLog "Relaunching updated app: $($cfg.appExePath)"`,
      `      Start-Process -FilePath $cfg.appExePath`,
      `    }`,
      `  }`,
      `} catch {`,
      `  Write-UpdateLog "Update failed: $($_.Exception.Message)"`,
      `  if (Test-Path -LiteralPath $cfg.appExePath) {`,
      `    Start-Process -FilePath $cfg.appExePath`,
      `  }`,
      `} finally {`,
      `  Start-Sleep -Seconds 2`,
      `  try { Remove-Item -LiteralPath $cfg.installerPath -Force -ErrorAction SilentlyContinue } catch {}`,
      `  try { Remove-Item -LiteralPath $cfgPath -Force -ErrorAction SilentlyContinue } catch {}`,
      `}`,
      '',
    ].join('\r\n');

    // Write with UTF-8 BOM so Windows PowerShell 5.1 reads UTF-8 cleanly
    fs.writeFileSync(scriptPath, '\uFEFF' + psScript, 'utf8');
    return { scriptPath };
  }

  public async downloadAndApplyUpdate(
    onProgress: (event: UpdateProgressEvent) => void
  ): Promise<{ success: boolean; error?: string; cancelled?: boolean }> {
    if (this.isBusy) {
      return { success: false, error: 'عملية تحديث جارية بالفعل' };
    }

    const mode = this.getInstallMode();
    if (mode === 'dev') {
      return {
        success: false,
        error: 'التثبيت التلقائي يعمل فقط داخل نسخة Windows المثبّتة أو المحمولة (.exe). يمكنك تحميل التحديث يدوياً من صفحة الإصدارات.',
      };
    }

    this.isBusy = true;
    this.cancelled = false;

    try {
      onProgress({ stage: 'checking', percent: 0, message: 'جاري التحقق من رابط التحديث...' });

      const check = this.lastCheck?.hasUpdate ? this.lastCheck : await this.checkForUpdates();
      if (!check.success || !check.hasUpdate || !check.downloadUrl || !check.latest) {
        return {
          success: false,
          error: check.error || 'لا يوجد تحديث جديد جاهز للتنزيل حالياً.',
        };
      }

      const assetInfo =
        mode === 'portable'
          ? check.latest.portable || check.latest.setup
          : check.latest.setup || check.latest.portable;
      const expectedSize = assetInfo?.size || 0;
      const expectedSha256 = (assetInfo?.sha256 || '').trim().toLowerCase();

      const updateTempDir = path.join(os.tmpdir(), 'isf-detainees-update');
      if (!fs.existsSync(updateTempDir)) {
        fs.mkdirSync(updateTempDir, { recursive: true });
      }
      const installerPath = path.join(updateTempDir, 'update-installer.exe');

      await this.downloadFile(check.downloadUrl, installerPath, expectedSize, onProgress);

      this.activeRequest = null;

      if (this.cancelled) {
        try {
          if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath);
        } catch {
          // ignore
        }
        onProgress({ stage: 'cancelled', percent: 0, message: 'تم إلغاء تنزيل التحديث.' });
        return { success: false, cancelled: true };
      }

      // Basic sanity size check (> 100 KB)
      const actualSize = fs.statSync(installerPath).size;
      if (actualSize < 100 * 1024) {
        fs.unlinkSync(installerPath);
        throw new Error('الملف الذي تم تنزيله غير مكتمل أو تالف.');
      }

      // SHA-256 verification when provided by manifest
      if (expectedSha256 && /^[a-f0-9]{64}$/.test(expectedSha256)) {
        onProgress({ stage: 'verifying', percent: 99, message: 'جاري التحقق من سلامة وبصمة الملف (SHA-256)...' });
        const actualSha256 = await this.computeSha256(installerPath);
        if (actualSha256 !== expectedSha256) {
          fs.unlinkSync(installerPath);
          throw new Error('فشل التحقق من سلامة ملف التحديث (SHA-256 غير مطابق). تم إلغاء التحديث لحماية جهازك.');
        }
      }

      // Always persist SQLite DB and create safety backup before replacing binaries
      onProgress({
        stage: 'backing_up',
        percent: 99,
        message: 'جاري حفظ قاعدة البيانات وإنشاء نسخة احتياطية آمنة...',
      });
      this.createPreUpdateBackup();

      // Prepare detached updater helper script
      onProgress({
        stage: 'installing',
        percent: 100,
        message: 'جاري تطبيق التحديث وإعادة تشغيل البرنامج تلقائياً...',
      });

      const targetPath =
        mode === 'portable'
          ? (process.env.PORTABLE_EXECUTABLE_FILE || process.execPath).trim()
          : process.execPath;

      const { scriptPath } = this.writeWindowsHelperScript(updateTempDir, {
        pid: process.pid,
        mode,
        installerPath,
        targetPath,
        appExePath: process.execPath,
        logPath: path.join(getDataBaseDir(), 'update-last.log'),
      });

      const ps = spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        }
      );
      ps.unref();

      onProgress({
        stage: 'done',
        percent: 100,
        message: 'سيتم إغلاق البرنامج الآن لتطبيق التحديث ثم إعادة تشغيله تلقائياً...',
      });

      setTimeout(() => {
        app.quit();
      }, 700);

      return { success: true };
    } catch (err) {
      this.activeRequest = null;
      if (err instanceof Error && err.message === 'CANCELLED') {
        onProgress({ stage: 'cancelled', percent: 0, message: 'تم إلغاء تنزيل التحديث.' });
        return { success: false, cancelled: true };
      }

      const msg = err instanceof Error ? err.message : String(err);
      onProgress({ stage: 'error', percent: 0, message: msg });
      return { success: false, error: msg };
    } finally {
      this.isBusy = false;
    }
  }
}
