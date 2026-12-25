#!/usr/bin/env node
'use strict';
// Installs the Android app on the connected emulator (or phone) and checks what only a device can show.
//   node scripts/android-smoke.js <app.apk> <outDir>
// Needs adb in PATH and the ws package. For an emulator build with: ./gradlew assembleDebug -Pemulator
// Prints one line per check, writes screenshots and logcat.txt, exits 1 if a check fails.
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');

const [apk, out] = process.argv.slice(2);
if (!apk || !out) { console.error('usage: node scripts/android-smoke.js <app.apk> <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const PKG = 'com.gamenest.app.debug', ACT = PKG + '/com.gamenest.app.MainActivity', PORT = 13000;
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64e6, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (cmd) => { try { return adb('shell', cmd); } catch (e) { return String(e.stdout || ''); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (ms, fn) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(400); } };
let failed = 0;
process.exitCode = 1; // if the emulator dies, node can run out of work and leave early: that is not a pass
const check = (name, ok, note) => { if (!ok) failed++; console.log((ok ? 'ok    ' : 'FAIL  ') + name + (note ? '  (' + note + ')' : '')); };
const shot = (name) => fs.writeFileSync(path.join(out, name + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6, timeout: 60000 }));
const pid = () => sh('pidof ' + PKG).trim();
const serverUp = () => new Promise((r) => { const q = http.get({ port: PORT, path: '/', timeout: 1500 }, (res) => { res.resume(); r(res.statusCode === 200); }); q.on('error', () => r(false)); q.on('timeout', () => { q.destroy(); r(false); }); });

// Evaluate in the app's page over the WebView's devtools socket
async function js(expression) {
  const socket = await until(20000, () => (sh('cat /proc/net/unix').match(new RegExp('webview_devtools_remote_' + pid())) || [])[0]);
  if (!socket) throw new Error('no devtools socket');
  adb('forward', 'tcp:13922', 'localabstract:' + socket);
  const pages = await until(20000, () => new Promise((r) => http.get({ port: 13922, path: '/json' }, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => { try { const p = JSON.parse(b).filter((x) => /localhost:3000/.test(x.url)); r(p.length && p); } catch (e) { r(null); } }); }).on('error', () => r(null))));
  if (!pages) throw new Error('no page');
  const ws = new WebSocket('ws://127.0.0.1:13922/devtools/page/' + pages[0].id);
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const res = await new Promise((r) => { ws.on('message', (m) => { m = JSON.parse(m); if (m.id === 1) r(m); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); });
  ws.close();
  if (res.result.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 300));
  return res.result.result.value;
}

async function start(label) {
  const t = Date.now();
  sh('am start -W -n ' + ACT);
  const ok = await until(180000, serverUp);
  await until(30000, () => js('document.readyState === "complete"').catch(() => false));
  return { ok, label, seconds: Math.round((Date.now() - t) / 100) / 10 };
}

(async () => {
  console.log('Android ' + sh('getprop ro.build.version.release').trim() + ', ' + sh('wm size').trim());
  try { adb('uninstall', PKG); } catch (e) { /* not installed */ }
  adb('install', '-r', apk); adb('forward', 'tcp:' + PORT, 'tcp:3000'); sh('logcat -c');
  // KeepAlive asks for these on the first room; the dialogs would lie over every later check
  sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS'); sh('dumpsys deviceidle whitelist +' + PKG);
  sh('settings put secure show_ime_with_hard_keyboard 1');
  sh('settings put global hide_error_dialogs 1'); // a slow emulator says "System UI isn't responding" over the app

  const button = (id) => {
    sh('uiautomator dump /sdcard/ui.xml');
    const m = sh('cat /sdcard/ui.xml').match(new RegExp('resource-id="android:id/' + id + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"'));
    return m && m.slice(1).map(Number);
  };
  const first = await start('first');
  check('first start', first.ok, first.seconds + ' s, WebView ' + await js('navigator.userAgent.match(/Chrome\\/(\\d+)/)[1]'));
  await sleep(3000);
  const anr = button('aerr_wait'); // a slow emulator: "System UI isn't responding" lies over the app
  if (anr) { sh(`input tap ${(anr[0] + anr[2]) / 2} ${(anr[1] + anr[3]) / 2}`); await sleep(3000); }
  shot('1-lobby');
  // An old WebView: the app must say so, and keep serving while the page is open in the phone's browser
  const old = Number(await js('navigator.userAgent.match(/Chrome\\/(\\d+)/)[1]')) < 105;
  if (old) {
    const b = button('button1');
    check('old WebView is explained', !!b);
    if (b) {
      sh(`input tap ${(b[0] + b[2]) / 2} ${(b[1] + b[3]) / 2}`); await sleep(20000); shot('1-browser');
      check('browser button leaves the app, server stays', !/mCurrentFocus.*gamenest/.test(sh('dumpsys window')) && /isForeground=true/.test(sh('dumpsys activity services ' + PKG)) && await serverUp());
    }
  }
  sh('am force-stop ' + PKG); await sleep(1500); sh('logcat -c');
  const second = await start('second');
  check('second start skips the unpacking', second.ok && !/Extracting nodejs-project/.test(adb('logcat', '-d', '-s', 'LocalGames')), second.seconds + ' s');
  await sleep(2000);
  if (old) { sh('input keyevent 4'); await sleep(1500); }

  // The bar above the page speaks the page's language, also when nobody has chosen one yet
  const bar = () => { sh('uiautomator dump /sdcard/ui.xml'); return (sh('cat /sdcard/ui.xml').match(/text="([^"]*)" resource-id="[^"]*:id\/statusBar"/) || [])[1] || ''; };
  const english = await until(45000, () => { const t = bar(); return /visit|No Wi-Fi/.test(t) && t; });
  check('bar in the language of the phone', english, english || bar());
  await js('setTimeout(() => _switchLang("ja"), 50); 1'); await sleep(4000);
  const japanese = await until(45000, () => { const t = bar(); return /アクセス|ひとり/.test(t) && t; });
  check('bar follows the language of the page', japanese, japanese || bar()); shot('1-japanese');
  await js('setTimeout(() => _switchLang("en"), 50); 1'); await sleep(4000);

  // Page clear of the bars: the WebView must end above the navigation bar, and shrink for the keyboard
  const fullH = await js('innerHeight');
  await js(`(() => { const i = document.createElement('input'); i.id = 'smokeInput'; i.style.cssText = 'position:fixed;left:20px;top:40%;z-index:99999;width:200px;height:48px;background:#fff'; document.body.appendChild(i); const r = i.getBoundingClientRect(); return 1; })()`);
  const at = await js(`(() => { const r = document.getElementById('smokeInput').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, devicePixelRatio]; })()`);
  const bounds = (sh('dumpsys activity top').match(/android\.webkit\.WebView\{[^}]* (\d+),(\d+)-(\d+),(\d+)[^}]*app:id\/webview/) || []).slice(1).map(Number);
  const size = (sh('wm size').match(/(\d+)x(\d+)/) || []).slice(1).map(Number);
  check('page ends above the navigation bar', bounds.length === 4 && bounds[3] < size[1], 'page ' + bounds.join(',') + ' of ' + size.join('x'));
  // a slow emulator sometimes takes the tap for a long press, so try again
  const wait = button('aerr_wait'); // "System UI isn't responding" from before the setting above
  if (wait) { sh(`input tap ${(wait[0] + wait[2]) / 2} ${(wait[1] + wait[3]) / 2}`); await sleep(3000); }
  let small = null;
  for (let i = 0; i < 4 && !small; i++) {
    sh(`input tap ${Math.round(bounds[0] + at[0] * at[2])} ${Math.round(bounds[1] + at[1] * at[2])}`);
    small = await until(6000, async () => { const h = await js('innerHeight'); return h < fullH - 100 ? h : 0; });
  }
  check('page shrinks for the keyboard', !!small, fullH + ' -> ' + (small || 'unchanged'));
  await sleep(2500); shot('2-keyboard');
  check('keyboard is on screen', /mInputShown=true/.test(sh('dumpsys input_method')));
  sh('input keyevent 111'); await sleep(1500);
  if (await js('innerHeight') < fullH - 100) sh('input keyevent 4');
  await js('document.getElementById("smokeInput").remove()');

  // A room on this phone, with a guest coming in from outside
  const room = await js(`new Promise((ok) => { const ws = new WebSocket('ws://localhost:3000'); ws.onopen = () => ws.send(JSON.stringify({ type: 'create_room', data: { game: 'uno', lang: 'zh', options: {} } })); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type !== 'room_created') return; GNSession.set({ roomId: m.roomId, playerIndex: m.playerIndex, game: m.game, resumeToken: m.resumeToken }); ws.close(); ok(m.roomId); goToRoom(false); }; })`);
  await sleep(4000);
  const guest = new WebSocket('ws://127.0.0.1:' + PORT); let guestClosed = false, guestSeen = [];
  await new Promise((r, j) => { guest.on('open', r); guest.on('error', j); });
  guest.on('close', () => { guestClosed = true; });
  guest.on('message', (m) => { guestSeen.push(JSON.parse(m).type); });
  guest.send(JSON.stringify({ type: 'join_room', data: { roomId: room, lang: 'zh', name: 'Guest' } }));
  await sleep(1500);
  guest.send(JSON.stringify({ type: 'player_ready', data: {} }));
  await sleep(1000);
  await js('(document.getElementById("startGameBtn") || { click() {} }).click()'); await sleep(1500);
  await js('[...document.querySelectorAll("button")].filter((b) => b.offsetParent && /仍然开始|直接开始|开始/.test(b.textContent)).slice(-1).forEach((b) => b.click())');
  await sleep(3500); shot('3-game');
  const playing = guestSeen.some((t) => /state|started/.test(t));
  check('game runs with a guest', playing, [...new Set(guestSeen)].join(' '));
  check('screen stays on during the game', /KEEP_SCREEN_ON/.test(sh('dumpsys window windows').split('Window #').filter((w) => w.includes(PKG)).join('')));

  // Home button: the server must go on answering
  const before = pid();
  sh('input keyevent 3'); await sleep(6000); shot('4-home');
  const svc = sh('dumpsys activity services ' + PKG);
  const note = sh('dumpsys notification --noredact').split('NotificationRecord(').filter((n) => n.includes('pkg=' + PKG)).join('');
  check('notification tells how the game goes', /房间 [A-Z0-9]{4}/.test(note) || note.includes(room), (note.match(/android\.title=[^\n]*/) || ['no title'])[0]);
  // Android 16 itself has the API but does not allow it yet, 16.1 does
  if (/live update: .*allowed=true/.test(adb('logcat', '-d', '-s', 'LocalGames'))) check('it is a Live Update', /PROMOTED_ONGOING/.test(note), (note.match(/flags=[^\n]{0,120}/) || [''])[0]);
  fs.writeFileSync(path.join(out, 'notification.txt'), note);
  sh('cmd statusbar expand-notifications'); await sleep(2500); shot('4-shade'); await sleep(6000); shot('4-shade-later');
  fs.writeFileSync(path.join(out, 'systemui.txt'), sh('dumpsys activity service com.android.systemui/.SystemUIService')); sh('cmd statusbar collapse'); await sleep(1500);
  check('room service runs in the background', /RoomService/.test(svc) && /isForeground=true/.test(svc));
  await sleep(75000);
  check('server answers after 80 s in the background', await serverUp());
  check('guest still connected', !guestClosed);
  sh('am start -n ' + ACT); await sleep(4000);
  check('service lets go of the locks when the host is back', !/GameNest:room/.test(sh('dumpsys power | grep PARTIAL_WAKE_LOCK')));

  // The activity dies and is made again in the same process: Node must not start twice
  sh('settings put global always_finish_activities 1'); sh('input keyevent 3'); await sleep(4000);
  sh('am start -n ' + ACT); await sleep(8000);
  sh('settings put global always_finish_activities 0');
  check('survives a re-created activity', pid() === before && await serverUp(), 'pid ' + before + ' -> ' + pid());
  check('room page comes back', /game\.html/.test(await js('location.href')));
  shot('5-recreated');

  // The page's own process is killed
  try { adb('root'); await sleep(3000); adb('wait-for-device'); adb('forward', 'tcp:' + PORT, 'tcp:3000'); } catch (e) { /* not rootable */ }
  const renderers = sh('ps -A -o PID,NAME').split('\n').filter((l) => /webview.*sandboxed|sandboxed_process/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
  if (renderers.length) {
    sh('kill -9 ' + renderers.join(' ')); await sleep(10000);
    check('survives a killed page process', pid() === before && /game\.html/.test(await js('location.href').catch(() => '')), 'pid ' + before + ' -> ' + pid());
    shot('6-page-killed');
  } else console.log('skip  killed page process (none found)');

  // Turn the phone (the app follows the sensor, not the system rotation setting). Emulator only.
  const wide = () => js('innerWidth > innerHeight').catch(() => false);
  let emulator = true;
  try { adb('emu', 'sensor', 'set', 'acceleration', '9.81:0:0'); } catch (e) { emulator = false; }
  if (emulator) {
    check('follows the phone into landscape', !!(await until(15000, wide)));
    await sleep(2000); shot('7-landscape');
    await sleep(6000); shot('7-landscape-later');
    const cards = await js('(() => { const r = [...document.querySelectorAll(".ct-hand *")].map((e) => e.getBoundingClientRect().bottom); return [Math.round(Math.max(...r)), innerHeight]; })()');
    if (!old) check('hand is in view when held sideways', cards[0] <= cards[1], 'cards end at ' + cards.join(' of '));
    check('landscape page does not scroll sideways', await js('document.documentElement.scrollWidth <= innerWidth'));
    adb('emu', 'sensor', 'set', 'acceleration', '0:9.81:0');
    check('and back', !!(await until(15000, async () => !(await wide()))));
  } else console.log('skip  turning the phone (not an emulator)');
  // Fullscreen landscape, as the menu button asks for it
  await js('GameNestNative.setImmersiveLandscape(true)');
  check('fullscreen turns to landscape', !!(await until(15000, wide)));
  await sleep(2000); shot('8-fullscreen');
  await js('GameNestNative.setImmersiveLandscape(false)');
  check('leaving fullscreen turns back', !!(await until(15000, async () => !(await wide()))));
  guest.close();

  // Into a room and back out, slowed down to be photographed: the lobby must lie behind the table
  sh('settings put global animator_duration_scale 6'); sh('cmd overlay enable com.android.internal.systemui.navbar.gestural');
  sh('am force-stop ' + PKG); await sleep(2000); await start('third'); await sleep(3000);
  if (old) { sh('input keyevent 4'); await sleep(1500); }
  await js('GNSession.clear(); selectedGame = "uno"; createRoom(); 1');
  for (let i = 0; i < 4; i++) shot('10-enter-' + i);
  await sleep(4000);
  check('room opens with the slide', /game\.html/.test(await js('location.href')));
  const [w, h] = size;
  const swipe = spawn('adb', ['shell', `input swipe 2 ${h / 2} ${Math.round(w * 0.5)} ${h / 2} 5000`]);
  for (let i = 0; i < 4; i++) { await sleep(900); shot('11-back-' + i); }
  await new Promise((r) => (swipe.exitCode === null ? swipe.on('exit', r) : r()));
  for (let i = 0; i < 3; i++) shot('12-out-' + i);
  check('back gesture leads to the lobby', !!(await until(15000, async () => !/game\.html/.test(await js('location.href').catch(() => 'game.html')))));
  await sleep(3000); shot('13-lobby-again');
})().catch((e) => { failed++; console.log('FAIL  ' + e.stack); }).finally(() => {
  try { shot('9-end'); } catch (e) { /* device gone */ }
  let log = ''; try { log = adb('logcat', '-d'); } catch (e) { log = String(e.stdout || ''); }
  fs.writeFileSync(path.join(out, 'logcat.txt'), log);
  const fatal = log.split('\n').filter((l) => /FATAL EXCEPTION|Fatal signal/.test(l));
  check('no crash in the log', !fatal.length, fatal.slice(0, 3).join(' | ').slice(0, 300));
  process.exit(failed ? 1 : 0);
});
