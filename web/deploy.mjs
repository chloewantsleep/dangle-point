// Builds the web demo and publishes it on GitHub Pages (the gh-pages branch): `npm run web:deploy`.
import { execSync } from 'child_process';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const run = (c, cwd = ROOT) => execSync(c, { cwd, stdio: 'inherit' });
run('node web/build.mjs');
const remote = execSync('git remote get-url origin', { cwd: ROOT }).toString().trim();
const DIST = path.join(ROOT, 'web', 'dist');
run('git init -q -b gh-pages && git add -A && git commit -q -m "Web demo"', DIST);
run(`git push -q -f ${remote} gh-pages`, DIST);
console.log('published: the gh-pages branch of', remote);
