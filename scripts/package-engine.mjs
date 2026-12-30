import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'garden-lib-'));
const out = resolve('dist');
mkdirSync(out, { recursive: true });
try {
  await build({
    configFile: false, publicDir: false,
    build: {
      outDir: dir, emptyOutDir: false, minify: false,
      lib: { entry: 'src/engine.ts', formats: ['es'], fileName: () => 'index.js' },
      rollupOptions: { external: ['three'] },
    },
  });
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', 'false',
    '--declaration', '--emitDeclarationOnly', '--outDir', dir], { stdio: 'inherit' });
  copyFileSync('LICENSE', join(dir, 'LICENSE'));
  copyFileSync('ENGINE.md', join(dir, 'README.md'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'voice-garden', version: '0.1.0', license: 'MIT', type: 'module',
    files: ['index.js', 'engine.d.ts', 'wavEncoder.d.ts', 'Backdrop.d.ts'],
    exports: { '.': { types: './engine.d.ts', import: './index.js' } },
    types: './engine.d.ts', sideEffects: false,
    peerDependencies: { three: '^0.170.0' },
  }, null, 2));
  execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', out], { cwd: dir, stdio: 'inherit' });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
