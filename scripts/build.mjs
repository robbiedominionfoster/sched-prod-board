// Copies app/ to dist/ and stamps the build: the git sha goes into <meta name="build"> and the footer.
// Recordings in recordings/ (not in git) ship with the site so they get a public link.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const dirty = execSync('git status --porcelain -- app').toString().trim();
if (dirty) throw new Error(`app/ has uncommitted changes; commit first so the sha names this build:\n${dirty}`);
const sha = execSync('git log -1 --format=%H -- app').toString().trim();

rmSync('dist', { recursive: true, force: true });
cpSync('app', 'dist', { recursive: true });
const html = readFileSync('dist/index.html', 'utf8').replaceAll('__BUILD_SHA__', sha);
writeFileSync('dist/index.html', html);
if (existsSync('recordings')) {
  cpSync('recordings', 'dist/recordings', { recursive: true, filter: (src) => !/\.json$/.test(src) });
}
writeFileSync('dist/_headers', '/recordings/*\n  Content-Type: video/webm\n  Access-Control-Allow-Origin: *\n');
console.log(sha);
