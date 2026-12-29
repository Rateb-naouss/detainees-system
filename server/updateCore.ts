import fs from 'fs';
import https from 'https';
import path from 'path';

export const ALLOWED_GITHUB_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'codeload.github.com',
]);

export const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export interface BuildMeta {
  version: string;
  repo: string;
  commitSha: string;
  shortSha: string;
  branch: string;
  tagName: string;
  isTag: boolean;
  builtAt: string;
}

export interface UpdateAssetInfo {
  fileName: string;
  size: number;
  sha256: string;
  downloadUrl?: string;
}

export interface UpdateManifest {
  schemaVersion: number;
  version: string;
  commitSha: string;
  shortSha: string;
  branch: string;
  repo: string;
  releaseTag: string;
  builtAt: string;
  notes: string;
  setup: UpdateAssetInfo | null;
  portable: UpdateAssetInfo | null;
}

export interface UpdateConfig {
  repo: string;
}

export interface UpdateCheckResult {
  success: boolean;
  hasUpdate: boolean;
  repo: string;
  current: BuildMeta;
  latest?: UpdateManifest;
  assetKind?: 'setup' | 'portable';
  downloadUrl?: string;
  releasePageUrl?: string;
  reason?: string;
  error?: string;
  checkedAt: string;
}

export interface UpdateProgressEvent {
  stage: 'checking' | 'downloading' | 'verifying' | 'backing_up' | 'installing' | 'done' | 'error' | 'cancelled';
  percent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message: string;
}

/**
 * Normalizes a GitHub repository input such as:
 * - "owner/repo"
 * - "https://github.com/owner/repo"
 * - "https://github.com/owner/repo.git"
 */
export function normalizeGitHubRepo(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';

  let cleaned = trimmed;
  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+\/[^/\s?#]+)/i);
  if (urlMatch) {
    cleaned = urlMatch[1];
  }
  cleaned = cleaned.replace(/\.git$/i, '').replace(/\/+$/, '');

  return REPO_PATTERN.test(cleaned) ? cleaned : '';
}

export function isAllowedGitHubUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    (v || '')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function readBuildMeta(metaPath: string, fallbackVersion: string): BuildMeta {
  const fallback: BuildMeta = {
    version: fallbackVersion || '1.0.0',
    repo: '',
    commitSha: '',
    shortSha: '',
    branch: '',
    tagName: '',
    isTag: false,
    builtAt: '',
  };

  try {
    if (metaPath && fs.existsSync(metaPath)) {
      const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<BuildMeta>;
      return {
        version: String(raw.version || fallback.version),
        repo: normalizeGitHubRepo(String(raw.repo || '')),
        commitSha: String(raw.commitSha || ''),
        shortSha: String(raw.shortSha || (raw.commitSha ? String(raw.commitSha).slice(0, 7) : '')),
        branch: String(raw.branch || ''),
        tagName: String(raw.tagName || ''),
        isTag: Boolean(raw.isTag),
        builtAt: String(raw.builtAt || ''),
      };
    }
  } catch {
    // Ignore malformed metadata
  }

  return fallback;
}

export function readUpdateConfig(configPath: string): UpdateConfig {
  try {
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<UpdateConfig>;
      return {
        repo: normalizeGitHubRepo(String(raw.repo || '')),
      };
    }
  } catch {
    // Ignore invalid config
  }
  return { repo: '' };
}

export function writeUpdateConfig(configPath: string, config: UpdateConfig): UpdateConfig {
  const normalized: UpdateConfig = {
    repo: normalizeGitHubRepo(config.repo || ''),
  };
  const dir = path.dirname(configPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(configPath, JSON.stringify(normalized, null, 2), 'utf8');
  return normalized;
}

/**
 * Fetches JSON over HTTPS strictly from allowlisted GitHub hosts with redirect support.
 */
export function fetchGitHubJson<T = unknown>(url: string, redirectsLeft = 5): Promise<{ status: number; data: T | null }> {
  return new Promise((resolve, reject) => {
    if (!isAllowedGitHubUrl(url)) {
      reject(new Error('تم رفض رابط غير موثوق خارج GitHub'));
      return;
    }

    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'ISF-Detainees-Registry-Updater/1.0',
          Accept: 'application/json',
          'Cache-Control': 'no-cache',
        },
        timeout: 15000,
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;

        if ([301, 302, 303, 307, 308].includes(status) && location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('عدد تحويلات الرابط كبير جداً'));
            return;
          }
          const nextUrl = new URL(location, url).toString();
          fetchGitHubJson<T>(nextUrl, redirectsLeft - 1).then(resolve).catch(reject);
          return;
        }

        if (status === 404) {
          res.resume();
          resolve({ status: 404, data: null });
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`خطأ من خادم GitHub (رمز ${status})`));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        const maxBytes = 2 * 1024 * 1024; // 2 MB cap for JSON metadata

        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy(new Error('حجم استجابة التحديث غير متوقع'));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          try {
            const text = Buffer.concat(chunks).toString('utf8');
            resolve({ status, data: JSON.parse(text) as T });
          } catch {
            reject(new Error('تعذر قراءة بيانات التحديث من GitHub'));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('انتهت مهلة الاتصال بـ GitHub، تحقق من الإنترنت'));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

function buildAssetDownloadUrl(repo: string, releaseTag: string, asset: UpdateAssetInfo | null): string {
  if (!asset) return '';
  if (asset.downloadUrl && isAllowedGitHubUrl(asset.downloadUrl)) {
    return asset.downloadUrl;
  }
  if (!asset.fileName) return '';
  const safeTag = encodeURIComponent(releaseTag || 'latest-build');
  const safeFile = encodeURIComponent(path.basename(asset.fileName));
  return `https://github.com/${repo}/releases/download/${safeTag}/${safeFile}`;
}

function normalizeManifest(raw: Partial<UpdateManifest>, fallbackRepo: string, fallbackTag: string): UpdateManifest | null {
  if (!raw || typeof raw !== 'object' || (!raw.setup && !raw.portable)) {
    return null;
  }

  const repo = normalizeGitHubRepo(String(raw.repo || fallbackRepo)) || fallbackRepo;
  const releaseTag = String(raw.releaseTag || fallbackTag || 'latest-build');

  const sanitizeAsset = (a: Partial<UpdateAssetInfo> | null | undefined): UpdateAssetInfo | null => {
    if (!a || !a.fileName) return null;
    const fileName = path.basename(String(a.fileName));
    if (!fileName.toLowerCase().endsWith('.exe')) return null;
    const info: UpdateAssetInfo = {
      fileName,
      size: Number(a.size) || 0,
      sha256: String(a.sha256 || '').trim().toLowerCase(),
    };
    info.downloadUrl = buildAssetDownloadUrl(repo, releaseTag, {
      ...info,
      downloadUrl: a.downloadUrl,
    });
    return info;
  };

  return {
    schemaVersion: Number(raw.schemaVersion) || 1,
    version: String(raw.version || '1.0.0'),
    commitSha: String(raw.commitSha || ''),
    shortSha: String(raw.shortSha || (raw.commitSha ? String(raw.commitSha).slice(0, 7) : '')),
    branch: String(raw.branch || ''),
    repo,
    releaseTag,
    builtAt: String(raw.builtAt || ''),
    notes: String(raw.notes || ''),
    setup: sanitizeAsset(raw.setup),
    portable: sanitizeAsset(raw.portable),
  };
}

interface GitHubReleaseApiResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: Array<{
    name: string;
    size: number;
    browser_download_url: string;
  }>;
}

function pickNewerManifest(a: UpdateManifest | null, b: UpdateManifest | null): UpdateManifest | null {
  if (!a) return b;
  if (!b) return a;

  const semverDiff = compareSemver(a.version, b.version);
  if (semverDiff !== 0) return semverDiff > 0 ? a : b;

  const timeA = Date.parse(a.builtAt || '') || 0;
  const timeB = Date.parse(b.builtAt || '') || 0;
  return timeB > timeA ? b : a;
}

export function isManifestNewerThanCurrent(latest: UpdateManifest, current: BuildMeta): { newer: boolean; reason: string } {
  // Exact same commit -> already up to date
  if (latest.commitSha && current.commitSha && latest.commitSha === current.commitSha) {
    return { newer: false, reason: 'أنت تستخدم أحدث بناء متاح بالفعل' };
  }

  // Semver bump takes top priority
  const semverDiff = compareSemver(latest.version, current.version);
  if (semverDiff > 0) {
    return { newer: true, reason: `يتوفر إصدار أحدث (${latest.version})` };
  }

  // Same version but newer commit/build timestamp (standard git push to main)
  if (semverDiff === 0 && latest.commitSha && current.commitSha && latest.commitSha !== current.commitSha) {
    const latestMs = Date.parse(latest.builtAt || '') || 0;
    const currentMs = Date.parse(current.builtAt || '') || 0;
    if (latestMs === 0 || currentMs === 0 || latestMs >= currentMs) {
      return {
        newer: true,
        reason: `يتوفر تحديث جديد من GitHub (${latest.shortSha || latest.commitSha.slice(0, 7)})`,
      };
    }
    return { newer: false, reason: 'النسخة المثبّتة أحدث من آخر بناء منشور' };
  }

  // Local build predates build-meta.json (no commitSha)
  if (!current.commitSha && latest.commitSha) {
    return {
      newer: true,
      reason: `يتوفر بناء محدّث من GitHub (${latest.shortSha || latest.version})`,
    };
  }

  return { newer: false, reason: 'أنت تستخدم أحدث إصدار متاح بالفعل' };
}

/**
 * Checks GitHub for the newest rolling "latest-build" manifest AND the latest tagged release.
 */
export async function checkGitHubForUpdates(params: {
  repo: string;
  current: BuildMeta;
  preferredKind?: 'setup' | 'portable';
}): Promise<UpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  const repo = normalizeGitHubRepo(params.repo);
  const { current } = params;
  const preferredKind: 'setup' | 'portable' = params.preferredKind || 'setup';

  if (!repo) {
    return {
      success: false,
      hasUpdate: false,
      repo: '',
      current,
      error: 'لم يتم تحديد مستودع GitHub بعد. أدخل اسم المستودع بصيغة owner/repo للمتابعة.',
      checkedAt,
    };
  }

  let rollingManifest: UpdateManifest | null = null;
  let taggedManifest: UpdateManifest | null = null;
  let sawNetworkError: string | null = null;

  // 1) Rolling "latest-build" manifest (CDN download, zero GitHub API rate limit!)
  const cacheBust = Date.now();
  const rollingUrl = `https://github.com/${repo}/releases/download/latest-build/latest-update.json?t=${cacheBust}`;
  try {
    const res = await fetchGitHubJson<Partial<UpdateManifest>>(rollingUrl);
    if (res.status === 200 && res.data) {
      rollingManifest = normalizeManifest(res.data, repo, 'latest-build');
    }
  } catch (err) {
    sawNetworkError = err instanceof Error ? err.message : String(err);
  }

  // 2) Latest tagged GitHub Release (in case a v* tag release is newer)
  const latestApiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  try {
    const res = await fetchGitHubJson<GitHubReleaseApiResponse>(latestApiUrl);
    if (res.status === 200 && res.data && res.data.tag_name) {
      const release = res.data;
      const manifestAsset = release.assets?.find((a) => a.name === 'latest-update.json');

      if (manifestAsset && isAllowedGitHubUrl(manifestAsset.browser_download_url)) {
        const mRes = await fetchGitHubJson<Partial<UpdateManifest>>(`${manifestAsset.browser_download_url}?t=${cacheBust}`);
        if (mRes.status === 200 && mRes.data) {
          taggedManifest = normalizeManifest(mRes.data, repo, release.tag_name || 'latest-build');
        }
      }

      // Fallback if release was created without latest-update.json
      if (!taggedManifest && Array.isArray(release.assets)) {
        const setupAsset = release.assets.find((a) => /setup.*\.exe$/i.test(a.name));
        const portableAsset = release.assets.find((a) => /portable.*\.exe$/i.test(a.name));
        if (setupAsset || portableAsset) {
          taggedManifest = normalizeManifest(
            {
              schemaVersion: 1,
              version: (release.tag_name || '').replace(/^v/i, '') || current.version,
              commitSha: '',
              shortSha: '',
              branch: '',
              repo,
              releaseTag: release.tag_name || '',
              builtAt: release.published_at || '',
              notes: (release.body || release.name || '').slice(0, 400),
              setup: setupAsset
                ? {
                    fileName: setupAsset.name,
                    size: setupAsset.size,
                    sha256: '',
                    downloadUrl: setupAsset.browser_download_url,
                  }
                : null,
              portable: portableAsset
                ? {
                    fileName: portableAsset.name,
                    size: portableAsset.size,
                    sha256: '',
                    downloadUrl: portableAsset.browser_download_url,
                  }
                : null,
            },
            repo,
            release.tag_name || ''
          );
        }
      }
    }
  } catch (err) {
    if (!rollingManifest) {
      sawNetworkError = err instanceof Error ? err.message : String(err);
    }
  }

  const latest = pickNewerManifest(rollingManifest, taggedManifest);

  if (!latest) {
    if (sawNetworkError) {
      return {
        success: false,
        hasUpdate: false,
        repo,
        current,
        error: `تعذر التحقق من التحديثات على GitHub: ${sawNetworkError}`,
        checkedAt,
      };
    }

    return {
      success: false,
      hasUpdate: false,
      repo,
      current,
      releasePageUrl: `https://github.com/${repo}/releases`,
      error:
        'لا يوجد بناء منشور بعد في GitHub Releases. ادفع التحديثات إلى الفرع main وانتظر انتهاء GitHub Actions لنشر ملف التحديث تلقائياً.',
      checkedAt,
    };
  }

  const chosenAsset =
    preferredKind === 'portable'
      ? latest.portable || latest.setup
      : latest.setup || latest.portable;
  const assetKind: 'setup' | 'portable' =
    chosenAsset && latest.portable && chosenAsset.fileName === latest.portable.fileName ? 'portable' : 'setup';

  const downloadUrl = buildAssetDownloadUrl(repo, latest.releaseTag, chosenAsset);
  const comparison = isManifestNewerThanCurrent(latest, current);

  return {
    success: true,
    hasUpdate: comparison.newer,
    repo,
    current,
    latest,
    assetKind,
    downloadUrl,
    releasePageUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(latest.releaseTag)}`,
    reason: comparison.reason,
    checkedAt,
  };
}
