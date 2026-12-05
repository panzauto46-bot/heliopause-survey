// Entrypoint for HELIOPAUSE (Node 22, standard library only).
// Copies the static browser game (game/) and browser captures (screenshots/)
// into MAKEFUN_OUTPUT_DIR (or /output in the grader sandbox) with deterministic
// world-readable permissions, then generates /output/dossier.json via buildDossier.

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * Recursively copy plain files and directories in sorted order without inheriting
 * read-only source modes from /bot, leaving every output directory 0755 and file 0644.
 */
function copyTreeDeterministic(sourceDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true, mode: 0o755 });
  chmodSync(targetDir, 0o755);

  const entries = readdirSync(sourceDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(sourceDir, entry.name);
    const dstPath = join(targetDir, entry.name);
    const st = statSync(srcPath);
    if (st.isDirectory()) {
      copyTreeDeterministic(srcPath, dstPath);
    } else if (st.isFile()) {
      const payload = readFileSync(srcPath);
      writeFileSync(dstPath, payload, { mode: 0o644 });
      chmodSync(dstPath, 0o644);
    }
  }
}

function packageSubmission(): void {
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const gameSrc = join(REPO_ROOT, 'game');
  const shotsSrc = join(REPO_ROOT, 'screenshots');

  copyTreeDeterministic(gameSrc, join(OUTPUT_DIR, 'game'));
  if (existsSync(shotsSrc)) {
    copyTreeDeterministic(shotsSrc, join(OUTPUT_DIR, 'screenshots'));
  }

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
    const dossierPath = join(OUTPUT_DIR, 'dossier.json');
    writeFileSync(dossierPath, dossierBytes, { mode: 0o644 });
    chmodSync(dossierPath, 0o644);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`HELIOPAUSE dossier check failed: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

packageSubmission();
