// Hook: po vsakem urejanju datoteke zažene Biome lint samo za to datoteko.
// Če Biome najde napako, jo vrne agentu (izhodna koda 2), da jo takoj popravi.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Claude Code pošlje podatke o urejanju kot JSON na standardni vhod
const input = JSON.parse(readFileSync(0, 'utf8'));
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = path.resolve(root, input.tool_input?.file_path ?? '');
const relative = path.relative(root, file).replaceAll('\\', '/');

// Preverjamo samo kodo v backend/ ali frontend/
const part = ['backend', 'frontend'].find((name) => relative.startsWith(`${name}/`));
if (!part || !/\.(ts|tsx|js|mjs)$/.test(relative)) {
  process.exit(0);
}

const partDir = path.join(root, part);
const biome = path.join(partDir, 'node_modules', '@biomejs', 'biome', 'bin', 'biome');
const args = [biome, 'lint', '--no-errors-on-unmatched', '--diagnostic-level=error', path.relative(partDir, file)];

try {
  execFileSync(process.execPath, args, { cwd: partDir, encoding: 'utf8', stdio: 'pipe' });
} catch (error) {
  console.error(`Biome je našel napake v ${relative}. Popravi jih:\n${error.stdout}${error.stderr}`);
  process.exit(2);
}