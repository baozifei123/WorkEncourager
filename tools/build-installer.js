'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const tools = path.join(root, 'tools');
const dist = path.join(root, 'dist');
const issPath = path.join(tools, 'installer.iss');
const exePath = path.join(dist, '上班鼓励器.exe');
const setupName = '上班鼓励器-Setup.exe';
const setupPath = path.join(dist, setupName);

function parseArgs(argv) {
  let version = '1.0.0';
  let skipExe = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--skip-exe') {
      skipExe = true;
    } else if (arg === '--version' && i + 1 < argv.length) {
      version = argv[++i];
    } else if (arg.startsWith('--version=')) {
      version = arg.slice('--version='.length);
    } else {
      throw new Error('不支持的参数：' + arg);
    }
  }
  if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version)) {
    throw new Error('版本号格式无效（需要如 1.0.0）：' + version);
  }
  return { version, skipExe };
}

function findIscc() {
  const candidates = [];
  if (process.env.INNO_SETUP_ISCC) candidates.push(process.env.INNO_SETUP_ISCC);
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  candidates.push(path.join(pf86, 'Inno Setup 6', 'ISCC.exe'));
  candidates.push(path.join(pf, 'Inno Setup 6', 'ISCC.exe'));
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  const probe = spawnSync('where', ['ISCC.exe'], { encoding: 'utf8' });
  if (probe.status === 0 && probe.stdout) {
    const found = probe.stdout.split(/\r?\n/).map(line => line.trim()).find(Boolean);
    if (found && fs.existsSync(found)) return found;
  }
  throw new Error('未找到 Inno Setup 6 的 ISCC.exe（可通过环境变量 INNO_SETUP_ISCC 指定路径）');
}

const { version, skipExe } = parseArgs(process.argv.slice(2));
const iscc = findIscc();

if (!skipExe || !fs.existsSync(exePath)) {
  const exeBuild = spawnSync(process.execPath, [path.join(tools, 'build-exe.js')], { stdio: 'inherit' });
  if (exeBuild.status !== 0) throw new Error('构建单文件 EXE 失败，退出码 ' + exeBuild.status);
}

fs.rmSync(setupPath, { force: true });
fs.rmSync(setupPath + '.sha256', { force: true });

const args = [
  '/Qp',
  '/DAppVersion=' + version,
  '/DSourceExe=' + exePath,
  '/DSourceReadme=' + path.join(root, 'README.md'),
  '/DOutputDir=' + dist,
  '/DOutputBaseName=' + path.basename(setupName, '.exe'),
  issPath
];

const compiler = spawnSync(iscc, args, { encoding: 'utf8' });
if (compiler.stdout) process.stdout.write(compiler.stdout);
if (compiler.stderr) process.stderr.write(compiler.stderr);
if (compiler.status !== 0) throw new Error('ISCC 编译安装包失败，退出码 ' + compiler.status);

const bytes = fs.readFileSync(setupPath);
const hash = crypto.createHash('sha256').update(bytes).digest('hex');
fs.writeFileSync(setupPath + '.sha256', hash + '  ' + setupName + '\r\n', 'utf8');
console.log('INSTALLER ' + setupPath);
console.log('VERSION ' + version);
console.log('SIZE ' + bytes.length);
console.log('SHA256 ' + hash);
console.log('INSTALLER PASS');
