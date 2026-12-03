'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const root = path.join(__dirname, '..');
const launcher = fs.readFileSync(path.join(root, 'tools', 'Launcher.cs'), 'utf8');
const build = fs.readFileSync(path.join(root, 'tools', 'build-exe.js'), 'utf8');
const hta = fs.readFileSync(path.join(root, '上班鼓励器.hta'), 'utf8');
const pet = fs.readFileSync(path.join(root, 'DesktopPet.cs'), 'utf8');
const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
const nativeAvailable = process.platform === 'win32' && fs.existsSync(csc);

function launcherMap() {
  const block = launcher.match(/ResourceMap = new string\[,\]\s*\{([\s\S]*?)\};/);
  assert.ok(block, 'Launcher.cs must declare ResourceMap');
  return [...block[1].matchAll(/\{\s*"([^"]+)"\s*,\s*@?"([^"]+)"\s*\}/g)].map(match => ({
    logical: match[1],
    target: match[2].replace(/\\/g, '/')
  }));
}

function buildMap() {
  const block = build.match(/const embedded = \[([\s\S]*?)\];/);
  assert.ok(block, 'build-exe.js must declare the embedded list');
  const entries = [...block[1].matchAll(/\['([^']+)',\s*'([^']+)'\]/g)].map(match => ({
    source: match[1],
    logical: match[2],
    target: match[1]
  }));
  const compiledBlock = build.match(/const compiledEmbedded = \[([\s\S]*?)\r?\n\];/);
  assert.ok(compiledBlock, 'build-exe.js must declare the compiledEmbedded list');
  for (const match of compiledBlock[1].matchAll(/^\s*\['([^']+)',\s*'([^']+)',\s*\[/gm)) {
    entries.push({ source: match[1], logical: match[2], target: match[2] });
  }
  return entries;
}

test('the launcher embeds every runtime asset and both resource lists stay in sync', () => {
  const targets = launcherMap(), sources = buildMap();
  assert.equal(targets.length, sources.length, 'launcher and build maps must have the same size');
  for (const entry of sources) {
    const target = targets.find(item => item.logical === entry.logical);
    assert.ok(target, 'Launcher.cs is missing a target for ' + entry.logical);
    assert.equal(target.target, entry.target, 'resource target must match its target path: ' + entry.logical);
    assert.ok(fs.existsSync(path.join(root, entry.source)), 'missing embedded source ' + entry.source);
  }

  const assets = new Set([
    ...[...pet.matchAll(/"(whale-[a-z-]+\.png)"/g)].map(match => match[1]),
    ...[...hta.matchAll(/assets\/([A-Za-z0-9._-]+)/g)].map(match => match[1])
  ]);
  for (const name of assets) {
    if (name === 'custom-character.png') continue;
    assert.ok(sources.some(item => item.source === 'assets/' + name),
      'runtime asset is not embedded in the EXE: ' + name);
  }

  for (const skin of ['warm-assistant', 'armored-whale']) {
    for (const pose of ['character', 'blink', 'tired', 'wave', 'celebrate', 'working', 'sprint', 'fight']) {
      const source = 'assets/skins/' + skin + '/' + pose + '.png';
      assert.ok(sources.some(item => item.source === source), 'skin frame is not embedded: ' + source);
    }
  }

  assert.ok(fs.existsSync(path.join(root, 'tools', 'app.ico')), 'launcher icon is missing');
});

test('Windows launcher restores a work bank hidden in the tray', { skip: !nativeAvailable }, t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'workbank-launcher-test-'));
  try {
    const executable = path.join(directory, 'launcher-test.exe');
    const compiled = spawnSync(csc, [
      '/nologo', '/target:exe', '/main:LauncherNativeTests', '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
      '/out:' + executable, path.join(root, 'tools', 'Launcher.cs'), path.join(__dirname, 'launcher-native.cs')
    ], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stdout + compiled.stderr);
    const result = spawnSync(executable, [], { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    if (result.stdout.includes('SKIP:')) t.skip('an existing work bank window must not be disturbed');
    else assert.match(result.stdout, /Hidden work bank activation passed/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('precompiled native InputSampler.exe writes valid idle samples and exits when alive file disappears', { skip: !nativeAvailable }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'workbank-sampler-test-'));
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  try {
    const samplerExe = path.join(directory, 'InputSampler.exe');
    const compiled = spawnSync(csc, [
      '/nologo', '/target:winexe', '/main:WorkBankSampler',
      '/out:' + samplerExe, path.join(root, 'InputSampler.cs')
    ], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stdout + compiled.stderr);
    const alive = path.join(directory, 'test.alive');
    const sample = path.join(directory, 'test.sample');
    fs.writeFileSync(alive, 'alive', 'ascii');
    const { spawn } = require('node:child_process');
    const child = spawn(samplerExe, [alive, sample], { stdio: 'ignore' });
    const exitPromise = new Promise(resolve => child.once('exit', code => resolve(code)));
    const deadline = Date.now() + 5000;
    while (!fs.existsSync(sample) && Date.now() < deadline) await sleep(50);
    assert.ok(fs.existsSync(sample), 'native sampler must produce a sample file promptly');
    const content = fs.readFileSync(sample, 'ascii').trim();
    assert.match(content, /^\d{12,16}\|\d+$/, 'sample must follow <utcEpochMs>|<idleMs>');
    fs.unlinkSync(alive);
    const exitCode = await Promise.race([exitPromise, sleep(4000).then(() => 'timeout')]);
    if (exitCode === 'timeout') { try { child.kill(); } catch (e) {} }
    assert.equal(exitCode, 0, 'native sampler must exit cleanly once alive file is removed');
    assert.equal(fs.existsSync(sample), false, 'native sampler must clean up its sample file on exit');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Inno Setup installer script targets per-user install, uses UTF-8 BOM, and preserves ledger by default on uninstall', () => {
  const issPath = path.join(root, 'tools', 'installer.iss');
  const islPath = path.join(root, 'tools', 'ChineseSimplified.isl');
  const scriptPath = path.join(root, 'tools', 'build-installer.js');
  assert.ok(fs.existsSync(issPath), 'tools/installer.iss must exist');
  assert.ok(fs.existsSync(islPath), 'tools/ChineseSimplified.isl must exist');
  assert.ok(fs.existsSync(scriptPath), 'tools/build-installer.js must exist');

  for (const file of [issPath, islPath]) {
    const raw = fs.readFileSync(file);
    assert.equal(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, true,
      path.basename(file) + ' must carry a UTF-8 BOM for Inno Setup Unicode parsing');
  }

  const iss = fs.readFileSync(issPath, 'utf8');
  assert.match(iss, /^PrivilegesRequired=lowest$/m, 'installer must not require admin/UAC');
  assert.match(iss, /SetupIconFile=app\.ico/, 'installer must use tools/app.ico');
  assert.match(iss, /MessagesFile:\s*"compiler:Default\.isl,ChineseSimplified\.isl"/, 'installer must load Chinese overlay');
  assert.match(iss, /上班鼓励器 · 工时银行/, 'installer must detect running app window title');
  assert.match(iss, /WorkEncourager-WorkBank\.lnk/, 'uninstaller must clean up the app startup shortcut');
  assert.match(iss, /MB_YESNO or MB_DEFBUTTON2/, 'ledger removal on uninstall must default to No');
});

