import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function computeSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function getCommitMessage() {
  try {
    return execSync('git log -1 --pretty=%s', {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf8')
      .trim();
  } catch {
    return '';
  }
}

async function main() {
  const releaseDir = path.join(rootDir, 'release');
  if (!fs.existsSync(releaseDir)) {
    throw new Error('release/ directory does not exist. Run electron-builder first.');
  }

  const metaPath = path.join(rootDir, 'dist-electron', 'build-meta.json');
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const buildMeta = fs.existsSync(metaPath)
    ? JSON.parse(fs.readFileSync(metaPath, 'utf8'))
    : {
        version: String(pkg.version || '1.0.0'),
        repo: (process.env.GITHUB_REPOSITORY || '').trim(),
        commitSha: (process.env.GITHUB_SHA || '').trim(),
        shortSha: (process.env.GITHUB_SHA || '').trim().slice(0, 7),
        branch: (process.env.GITHUB_REF_NAME || '').trim(),
        tagName: '',
        isTag: false,
        builtAt: new Date().toISOString(),
      };

  const files = fs.readdirSync(releaseDir).filter((f) => f.toLowerCase().endsWith('.exe'));
  const setupFile = files.find((f) => /setup/i.test(f));
  const portableFile = files.find((f) => /portable/i.test(f));

  if (!setupFile && !portableFile) {
    throw new Error('No Setup or Portable .exe files found in release/');
  }

  const setupInfo = setupFile
    ? {
        fileName: setupFile,
        size: fs.statSync(path.join(releaseDir, setupFile)).size,
        sha256: await computeSha256(path.join(releaseDir, setupFile)),
      }
    : null;

  const portableInfo = portableFile
    ? {
        fileName: portableFile,
        size: fs.statSync(path.join(releaseDir, portableFile)).size,
        sha256: await computeSha256(path.join(releaseDir, portableFile)),
      }
    : null;

  const releaseTag = buildMeta.isTag && buildMeta.tagName ? buildMeta.tagName : 'latest-build';
  const commitMessage = getCommitMessage();

  const manifest = {
    schemaVersion: 1,
    version: buildMeta.version,
    commitSha: buildMeta.commitSha,
    shortSha: buildMeta.shortSha,
    branch: buildMeta.branch,
    repo: buildMeta.repo,
    releaseTag,
    builtAt: buildMeta.builtAt || new Date().toISOString(),
    notes: commitMessage || `إصدار ${buildMeta.version}`,
    setup: setupInfo,
    portable: portableInfo,
  };

  const manifestPath = path.join(releaseDir, 'latest-update.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  // Generate clean release notes markdown for GitHub Releases
  const notesLines = [
    `## نظام إدارة الموقوفين - قوى الأمن الداخلي`,
    '',
    `- **الإصدار (Version):** \`${manifest.version}\``,
    manifest.shortSha ? `- **التحديث (Commit):** \`${manifest.shortSha}\`` : '',
    `- **تاريخ البناء:** \`${manifest.builtAt}\``,
    commitMessage ? `- **آخر تعديل:** ${commitMessage}` : '',
    '',
    '### الملفات المرفقة',
    setupInfo
      ? `- **Setup Installer:** \`${setupInfo.fileName}\` (${(setupInfo.size / 1048576).toFixed(1)} MB) — SHA-256: \`${setupInfo.sha256}\``
      : '',
    portableInfo
      ? `- **Portable EXE:** \`${portableInfo.fileName}\` (${(portableInfo.size / 1048576).toFixed(1)} MB) — SHA-256: \`${portableInfo.sha256}\``
      : '',
    '',
    '> يتم حفظ قاعدة البيانات `detainees.db` ومجلد الصور `uploads/photos` بالكامل عند التحديث.',
  ].filter(Boolean);

  fs.writeFileSync(path.join(releaseDir, 'release-notes.md'), notesLines.join('\n'), 'utf8');

  console.log(`[Update Manifest] Generated release/latest-update.json for tag "${releaseTag}"`);
}

main().catch((err) => {
  console.error('[Update Manifest] Failed:', err);
  process.exit(1);
});
