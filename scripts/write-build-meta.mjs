import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function safeExec(command) {
  try {
    return execSync(command, { cwd: rootDir, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .trim();
  } catch {
    return '';
  }
}

function detectRepoFromGitRemote() {
  const remote = safeExec('git config --get remote.origin.url');
  if (!remote) return '';
  const match = remote.match(/github\.com[:/]([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+?)(?:\.git)?$/i);
  return match ? match[1] : '';
}

export function writeBuildMeta(options = {}) {
  const outDir = options.outDir || path.join(rootDir, 'dist-electron');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  const envRepo = (process.env.GITHUB_REPOSITORY || '').trim();
  const repo = envRepo || detectRepoFromGitRemote();
  const commitSha = (process.env.GITHUB_SHA || '').trim() || safeExec('git rev-parse HEAD');
  const shortSha = commitSha ? commitSha.slice(0, 7) : '';
  const branch =
    (process.env.GITHUB_REF_NAME || '').trim() ||
    safeExec('git rev-parse --abbrev-ref HEAD') ||
    '';
  const refType = (process.env.GITHUB_REF_TYPE || '').trim();
  const isTag = refType === 'tag' || /^refs\/tags\//.test(process.env.GITHUB_REF || '');
  const tagName = isTag ? branch : '';

  const meta = {
    version: String(pkg.version || '1.0.0'),
    repo,
    commitSha,
    shortSha,
    branch: isTag ? '' : branch,
    tagName,
    isTag,
    builtAt: new Date().toISOString(),
  };

  const outPath = path.join(outDir, 'build-meta.json');
  fs.writeFileSync(outPath, JSON.stringify(meta, null, 2), 'utf8');
  console.log(
    `[Build Meta] Wrote ${path.relative(rootDir, outPath)} (v${meta.version}${meta.shortSha ? ` @ ${meta.shortSha}` : ''}${meta.repo ? ` | ${meta.repo}` : ''})`
  );
  return meta;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  writeBuildMeta();
}
