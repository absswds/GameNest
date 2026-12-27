#!/usr/bin/env node
const { spawn } = require('child_process');
const http = require('http');

const startup = require('./startup-port');

var URL;

if (process.argv[2] === 'doctor') {
  startup.doctor().then(function(code) { process.exitCode = code; });
// The `gamenest` command: only show the start screen of the server that runs in the background
} else if (process.argv[2] === '--screen') {
  startup.printRunningScreen(Number(process.env.PORT) || 3000, function(ok) { process.exitCode = ok ? 0 : 1; });
} else {
  start();
}

function start() {
  // Node would print the error after the hint
  process.on('uncaughtException', function(error) { console.error(error); process.exit(1); });
  // The installed command gives this hint itself
  process.on('exit', function(code) { if (code && !process.env.GAMENEST_COMMAND) console.error(startup.doctorHint()); });
  console.log(startup.startingText());
  const serverMod = require('./server');
  const serverInstance = serverMod.server;

  serverInstance.on('listening', function() {
    URL = 'http://localhost:' + serverMod.getActivePort();
    setTimeout(poll, 500, 0);
  });

  process.on('SIGINT', function() { process.exit(0); });
  process.on('SIGTERM', function() { process.exit(0); });
}

function poll(n) {
  if (n > 40) return;
  var req = http.get(URL, function(res) {
    if (res.statusCode >= 200 && res.statusCode < 400) {
      if (process.platform === 'win32') {
        spawn('cmd', ['/c', 'start', URL], { detached: true, stdio: 'ignore' });
      } else {
        // A server without a desktop has no xdg-open: the address is already printed, so keep running.
        spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [URL], { detached: true, stdio: 'ignore' }).on('error', function() {});
      }
    } else {
      setTimeout(poll, 500, n + 1);
    }
  });
  req.on('error', function() { setTimeout(poll, 500, n + 1); });
  req.setTimeout(2000, function() { req.destroy(); });
}
