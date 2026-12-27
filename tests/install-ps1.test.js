'use strict';
// install.ps1 and the `gamenest` command it makes, in Windows PowerShell 5.1 and in PowerShell 7.
// Folders are throw-away ones and HKCU: points to a key of its own, so the real PATH and Start menu stay as they are.
// The script comes over HTTP through the real `irm`, with the header GitHub sends; the release is a fake one.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'install.ps1');
const SHELLS = process.platform !== 'win32' ? [] : ['powershell.exe', 'pwsh.exe']
  .filter((s) => spawnSync(s, ['-NoProfile', '-Command', 'exit 7'], { windowsHide: true }).status === 7);

// Replaces what reaches the internet, the processes and the keyboard. $env:T_* come from run() below.
const HARNESS = String.raw`
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$key = "Software\$env:T_KEY"
[void][Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("$key\Environment")
Remove-PSDrive HKCU -Force
[void](New-PSDrive HKCU Registry "HKEY_CURRENT_USER\$key" -Scope Global)
$env:LOCALAPPDATA = "$env:T_DIR\Local"; $env:APPDATA = "$env:T_DIR\Roaming"; $env:USERPROFILE = $env:T_DIR
function global:Invoke-RestMethod($Uri, [switch]$UseBasicParsing, $TimeoutSec) {
  if ($Uri -like 'https://api.github.com/*') { $Uri = "$env:T_URL/release" }
  if ($Uri -like 'http://localhost:*/api/share-url*') { return [pscustomobject]@{ url = 'http://192.168.1.20:3000/?room=A' } }
  if ($Uri -notlike "$env:T_URL/*") { throw "no internet in tests: $Uri" }
  Microsoft.PowerShell.Utility\Invoke-RestMethod $Uri -UseBasicParsing
}
function global:Invoke-WebRequest($Uri, $OutFile, [switch]$UseBasicParsing) {
  Microsoft.PowerShell.Utility\Invoke-WebRequest "$env:T_URL/exe" -OutFile $OutFile -UseBasicParsing
}
function global:Get-Process($Name, $Id) { if (Test-Path "$env:T_DIR\running") {
  $p = [pscustomobject]@{ Id = 1; Path = "$env:LOCALAPPDATA\Programs\GameNest\GameNest-Windows.exe" }
  $p | Add-Member ScriptMethod WaitForExit { $true } -PassThru } }
function global:Stop-Process($Id, [switch]$Force) { Remove-Item "$env:T_DIR\running"; Write-Host 'T:stopped' }
function global:Get-NetTCPConnection { [pscustomobject]@{ LocalPort = [int](Get-Content "$env:T_DIR\running") } }
function global:Start-Process($FilePath, $ArgumentList, $WorkingDirectory, $WindowStyle, [switch]$NoNewWindow, [switch]$Wait, [switch]$PassThru) {
  Write-Host "T:start $(Split-Path $FilePath -Leaf) $ArgumentList port=$env:PORT lang=$env:GAMENEST_LANG command=$env:GAMENEST_COMMAND star=$env:GAMENEST_STAR"
  if ($env:T_BLOCKED) { throw 'This program is blocked by group policy' }
  $server = $ArgumentList -like '/d /c GameNest-Windows.exe*'
  if ($server -and $env:T_CRASH) { Set-Content "$WorkingDirectory\server.log" 'TypeError: broken on purpose' }
  elseif ($server) { Set-Content "$env:T_DIR\running" $env:PORT; [void](New-Item "$env:PKG_NATIVE_CACHE_PATH\pkg\tmp-1\file" -Force) }
  $p = [pscustomobject]@{ ExitCode = $(if ($ArgumentList -eq 'doctor') { [int]$env:T_DOCTOR } else { 0 }) }
  $p | Add-Member ScriptMethod WaitForExit { $env:T_CRASH -eq '1' }
  if ($PassThru) { $p }
}
$words = @($env:T_COMMAND -split ' ' | Where-Object { $_ -and $_ -ne 'start' })
if ($env:T_COMMAND) { & "$env:LOCALAPPDATA\Programs\GameNest\command.ps1" @words }
else { irm "$env:T_URL/install.ps1" | iex }
Write-Host "T:exit $LASTEXITCODE"
Write-Host "T:port=[$env:PORT]"
$k = Get-Item HKCU:\Environment
Write-Host "T:path=$($k.GetValue('Path', '', 'DoNotExpandEnvironmentNames'))"
if ($k.GetValueNames() -contains 'Path') { Write-Host "T:kind=$($k.GetValueKind('Path'))" }
`;

async function machine(t, shell) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gn-ps-'));
  const key = 'GameNestTest-' + crypto.randomUUID();
  const release = { tag: 'v3.1.1', exe: Buffer.from('MZ version one'), digest: null };
  const server = http.createServer((req, res) => {
    if (req.url === '/install.ps1') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(fs.readFileSync(SCRIPT));
    } else if (req.url === '/release') {
      const digest = release.digest || 'sha256:' + crypto.createHash('sha256').update(release.exe).digest('hex');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tag_name: release.tag, assets: [{ name: 'GameNest-universal.apk' },
        { name: 'GameNest-Windows.exe', digest, browser_download_url: release.url || `https://github.com/absswds/GameNest/releases/download/${release.tag}/GameNest-Windows.exe` }] }));
    } else if (req.url === '/exe') res.end(release.exe);
    else res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const harness = path.join(dir, 'harness.ps1');
  fs.writeFileSync(harness, '\ufeff' + HARNESS);
  const reg = (...args) => spawnSync('reg', args, { windowsHide: true, encoding: 'utf8' });
  t.after(() => {
    server.close();
    reg('delete', 'HKCU\\Software\\' + key, '/f');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const folder = path.join(dir, 'Local', 'Programs', 'GameNest');
  return {
    dir, folder, release,
    exe: path.join(folder, 'GameNest-Windows.exe'),
    link: path.join(dir, 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'GameNest.lnk'),
    running: () => fs.existsSync(path.join(dir, 'running')),
    setPath: (value) => reg('add', `HKCU\\Software\\${key}\\Environment`, '/v', 'Path', '/t', 'REG_EXPAND_SZ', '/d', value, '/f'),
    run: (command = '', env = {}) => new Promise((resolve) => {
      const child = spawn(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', harness], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PORT: 'mine', NO_COLOR: '', GAMENEST_PORT: '', GAMENEST_LANG: 'en', T_KEY: key, T_DIR: dir, T_COMMAND: command, T_URL: 'http://127.0.0.1:' + server.address().port, ...env },
      });
      let out = '';
      child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
      child.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
      child.on('close', () => {
        out = out.replace(/\r\n/g, '\n');
        if (process.env.GN_SHOW) console.log(`--- ${shell} ${t.name}: ${command || 'install'}\n${out}`);
        resolve(out);
      });
    }),
  };
}

for (const shell of SHELLS) {
  describe('install.ps1 in ' + shell, { concurrency: 4 }, () => {
    test('installs, starts and shows the screen; again: nothing new', async (t) => {
      const m = await machine(t, shell);
      m.setPath('%USERPROFILE%\\bin;C:\\x');
      const out = await m.run();
      assert.match(out, /T:exit 0/);
      assert.equal(fs.readFileSync(m.exe, 'latin1'), 'MZ version one');
      assert.match(out, /T:start cmd\.exe \/d \/c GameNest-Windows\.exe > server\.log 2>&1 port=\d+ lang=en/i);
      assert.match(out, /T:start GameNest-Windows\.exe --screen port=\d+ lang=en command=1 star=0/);
      assert.match(out, /choose Allow/);
      assert.match(out, /give the project a star: https|Give the project a star: https/);
      assert.doesNotMatch(out, /\[y\/N\]/);
      assert.ok(fs.existsSync(m.link));
      // %names% survive, and the user's own variables are as before
      assert.ok(out.includes(`T:path=%USERPROFILE%\\bin;C:\\x;${m.folder}\n`), out);
      assert.match(out, /T:kind=ExpandString/);
      assert.match(out, /T:port=\[mine\]/);
      assert.deepEqual(fs.readdirSync(m.folder).sort(), ['GameNest-Windows.exe', 'cache', 'command.ps1', 'gamenest.cmd', 'port.txt', 'version.txt']);

      const again = await m.run();
      assert.match(again, /already up to date/);
      assert.doesNotMatch(again, /T:stopped|T:start cmd/i);
      assert.equal(again.split(m.folder + '\n').length - 1, 1, 'one entry in PATH');
    });

    test('a wrong SHA-256, no SHA-256 or another address: nothing is installed or run', async (t) => {
      const m = await machine(t, shell);
      m.release.digest = 'sha256:' + '0'.repeat(64);
      const out = await m.run();
      assert.match(out, /SHA-256 is different/);
      assert.match(out, /T:exit 1/);
      m.release.digest = 'md5:1';
      assert.match(await m.run(), /download failed[^]*T:exit 1/);
      m.release.digest = null;
      m.release.url = 'https://github.com.evil.example/GameNest-Windows.exe';
      const third = await m.run();
      assert.match(third, /download failed[^]*T:exit 1/);
      assert.doesNotMatch(out + third, /T:start/);
      assert.ok(!fs.existsSync(m.folder));
      assert.ok(!fs.existsSync(m.link));
      assert.match(third, /T:path=\n/);
    });

    test('an old version: updated when it is closed, left alone while it runs and nobody can be asked', async (t) => {
      const m = await machine(t, shell);
      await m.run();
      m.release.tag = 'v3.2.0';
      m.release.exe = Buffer.from('MZ version two');
      const busy = await m.run('update');
      assert.match(busy, /nobody can be asked/);
      assert.doesNotMatch(busy, /T:stopped/);
      assert.equal(fs.readFileSync(m.exe, 'latin1'), 'MZ version one');

      assert.match(await m.run('stop'), /T:stopped\n[^]*GameNest is stopped/);
      m.release.digest = 'sha256:' + '0'.repeat(64);
      assert.match(await m.run('update'), /SHA-256 is different/);
      assert.equal(fs.readFileSync(m.exe, 'latin1'), 'MZ version one', 'a bad download leaves the old version');
      m.release.digest = null;
      const out = await m.run('update');
      assert.match(out, /newest version: 3\.2\.0/);
      assert.equal(fs.readFileSync(m.exe, 'latin1'), 'MZ version two');
      assert.ok(m.running());
    });

    test('the command: start, stop, uninstall asks first, anything else is explained', async (t) => {
      const m = await machine(t, shell);
      await m.run();
      await m.run('stop');
      assert.match(await m.run('stop'), /not running/);
      assert.match(await m.run('start', { GAMENEST_PORT: '43117' }), /port=43117[^]*--screen port=43117 .*star=1/);
      const out = await m.run('uninstall');
      for (const file of [m.exe, m.link, 'Entry in your PATH  ' + m.folder]) assert.ok(out.includes(file), file);
      assert.match(out, /Nothing was removed/);
      assert.ok(m.running() && fs.existsSync(m.exe));
      assert.match(await m.run('restart now'), /Usage: gamenest[^]*T:exit 2/);
    });

    test('a version that cannot draw the screen yet: the address in plain words, and no doctor', async (t) => {
      const m = await machine(t, shell);
      m.release.tag = 'v3.1.0';
      const out = await m.run();
      assert.match(out, /GameNest 3\.1\.0 is running\n\n[^\n]*Wi-Fi, open {2}http:\/\/192\.168\.1\.20:3000\n/);
      assert.match(out, /Start {2}gamenest\n {2}Stop {2}gamenest stop\n[^]*T:exit 0/);
      assert.doesNotMatch(out, /T:start [^\n]*--screen/);
      const doctor = await m.run('doctor');
      assert.match(doctor, /no doctor yet[^\n]*gamenest update[^]*T:exit 1/);
      assert.doesNotMatch(doctor, /T:start/);
    });

    test('doctor, and the way to it when the start fails', async (t) => {
      const m = await machine(t, shell);
      assert.match(await m.run('', { T_CRASH: '1' }), /GameNest did not start[^]*TypeError: broken on purpose\n\n {2}To find out what is wrong, run {2}gamenest doctor\nT:exit 1/);
      assert.ok(fs.existsSync(path.join(m.folder, 'port.txt')), 'doctor sees that it was started');
      const bad = await m.run('doctor', { T_DOCTOR: '1' });
      assert.match(bad, /T:start GameNest-Windows\.exe doctor [^\n]*lang=en[^]*T:exit 1/);
      assert.doesNotMatch(bad, /To find out/);
      assert.match(await m.run('doctor', { T_DOCTOR: '0' }), /T:exit 0/);
      assert.match(await m.run('doctor', { T_BLOCKED: '1' }), /cannot open it[^]*install\.ps1 \| iex[^]*T:exit 1/);
      await m.run('start');
      await m.run('stop');
      assert.ok(!fs.existsSync(path.join(m.folder, 'port.txt')), 'closed on purpose');
      assert.ok(!fs.existsSync(path.join(m.folder, 'cache')));
      fs.writeFileSync(path.join(m.dir, 'gamenest-doctor.txt'), '');
      assert.ok((await m.run('uninstall')).includes(path.join(m.dir, 'gamenest-doctor.txt')));
    });

    test('six languages arrive in one piece through irm', async (t) => {
      const m = await machine(t, shell);
      m.release.digest = 'none';
      const words = { zh: '下载失败。检查网络，再试一次。', 'zh-TW': '下載失敗。檢查網路，再試一次。', en: 'The download failed.', ja: 'ダウンロードできませんでした。', ko: '내려받지 못했어요.', es: 'Comprueba la conexión a internet' };
      const outs = await Promise.all(Object.keys(words).map((id) => m.run('', { GAMENEST_LANG: id })));
      Object.values(words).forEach((w, i) => assert.ok(outs[i].includes(w), outs[i]));
    });
  });
}

test('install.ps1: every language has every text, no byte order mark, no quotes PowerShell would take for its own', () => {
  const s = fs.readFileSync(SCRIPT, 'utf8');
  assert.notEqual(s.charCodeAt(0), 0xfeff);
  assert.doesNotMatch(s, /[\u2018-\u201e]/);
  const blocks = [...s.matchAll(/^ {4}'([\w-]+)' = @\{\r?\n([^]*?)\r?\n {4}\}/gm)].map(([, id, body]) => [id, Object.fromEntries(
    [...body.matchAll(/(\w+) = '([^']*)'/g)].map(([, k, v]) => [k, (v.match(/\{\d\}/g) || []).join('')]))]);
  assert.equal(blocks.length, 6);
  for (const [id, texts] of blocks) assert.deepEqual(texts, blocks[0][1], id);
});
