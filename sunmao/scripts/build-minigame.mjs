import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

if (!existsSync(tsc)) {
  console.error('未找到 TypeScript，请先运行 npm install');
  process.exit(1);
}

// 每次重新生成，避免旧的编译产物混入小游戏包
rmSync(dist, { recursive: true, force: true });
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.minigame.json'], { cwd: root, stdio: 'inherit' });

mkdirSync(dist, { recursive: true });
for (const file of ['game.js', 'game.json', 'project.config.json']) {
  cpSync(path.join(root, 'minigame', file), path.join(dist, file));
}
// 音效资源需要一起打进小游戏包
const audioDir = path.join(root, 'assets', 'audio');
if (existsSync(audioDir)) {
  cpSync(audioDir, path.join(dist, 'assets', 'audio'), { recursive: true });
}
console.log('抖音小游戏产物已生成：dist/');
