import fs from 'fs';
import path from 'path';

const KEEP_LOCALES = new Set(['ar.pak', 'en-US.pak']);

/**
 * Removes unused Chromium locale .pak files to keep the packaged app lean
 * while preserving Arabic (RTL) and English (US) support.
 */
export default async function afterPack(context) {
  const { appOutDir, electronPlatformName } = context;

  // On macOS, locales live inside Contents/Frameworks and should not be modified this way
  if (electronPlatformName === 'darwin' || electronPlatformName === 'mas') {
    return;
  }

  const localesDir = path.join(appOutDir, 'locales');
  if (!fs.existsSync(localesDir)) {
    return;
  }

  let removedCount = 0;
  let savedBytes = 0;

  for (const entry of fs.readdirSync(localesDir)) {
    if (!entry.endsWith('.pak') || KEEP_LOCALES.has(entry)) {
      continue;
    }

    const fullPath = path.join(localesDir, entry);
    try {
      const stats = fs.statSync(fullPath);
      if (stats.isFile()) {
        fs.unlinkSync(fullPath);
        removedCount++;
        savedBytes += stats.size;
      }
    } catch {
      // Ignore individual file errors
    }
  }

  if (removedCount > 0) {
    console.log(
      `[afterPack] Removed ${removedCount} unused locale files (saved ${(savedBytes / (1024 * 1024)).toFixed(1)} MB uncompressed)`
    );
  }
}
