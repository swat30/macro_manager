// Copies static renderer assets, and plucks app.js out of the scratch
// directory produced by tsconfig.renderer.json's whole-program emit
// (see tsconfig.renderer.json comment) before deleting the scratch dir.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

fs.copyFileSync(path.join(root, 'src/renderer/index.html'), path.join(root, 'dist/renderer/index.html'));

const tmpDir = path.join(root, 'dist/.renderer-tmp/renderer');
for (const file of ['app.js', 'app.js.map']) {
  fs.copyFileSync(path.join(tmpDir, file), path.join(root, 'dist/renderer', file));
}

fs.rmSync(path.join(root, 'dist/.renderer-tmp'), { recursive: true, force: true });
