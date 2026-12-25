// Finds the other GameNest servers on this Wi-Fi. In the app every phone runs its own server, so a
// friend's room is on the friend's phone: ask each address of this subnet for its open rooms.
// Plain HTTP to GET /api/rooms, so phones that still have an older version are found as well.
'use strict';
const http = require('http');

const SWEEP_EVERY_MS = 30000;
const AT_ONCE = 64;
const FORGET_AFTER = 3; // polls in a row without an answer

const isIPv4 = (ip) => /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split('.').every((n) => Number(n) < 256);
const toInt = (ip) => ip.split('.').reduce((a, n) => a * 256 + Number(n), 0);
const toIP = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');

// Every address next to ours; of a network larger than /24 only the 254 around us.
function neighbours(own) {
  const out = new Set();
  for (const { ip, netmask } of own) {
    if (!isIPv4(ip)) continue;
    const size = Math.min(256, 2 ** 32 - toInt(isIPv4(netmask || '') ? netmask : '255.255.255.0'));
    const base = Math.floor(toInt(ip) / size) * size;
    for (let i = 1; i < size - 1; i++) out.add(toIP(base + i));
  }
  for (const { ip } of own) out.delete(ip);
  return [...out];
}

function getJson(host, path, timeout) {
  return new Promise((resolve) => {
    let req;
    const done = (v) => { clearTimeout(timer); resolve(v); if (req) req.destroy(); };
    const timer = setTimeout(() => done(null), timeout); // for the whole answer, not only the first byte
    try {
      req = http.get('http://' + host + path, { agent: false }, (res) => {
        let text = '';
        if (res.statusCode !== 200) return done(null);
        res.setEncoding('utf8');
        res.on('data', (d) => { text += d; if (text.length > 65536) done(null); });
        res.on('end', () => { try { done(JSON.parse(text)); } catch (e) { done(null); } });
        res.on('error', () => done(null));
      });
      req.on('error', () => done(null));
    } catch (e) { done(null); }
  });
}

// Another device wrote this: keep only what the lobby shows, in the shape it expects.
function cleanRooms(data, host) {
  if (!data || !Array.isArray(data.rooms)) return null;
  const count = (n) => (Number.isInteger(n) && n >= 0 && n < 100 ? n : 0);
  return data.rooms.slice(0, 20)
    .filter((r) => r && /^[A-Za-z0-9]{1,8}$/.test(r.roomId) && /^[a-z0-9]{1,24}$/.test(r.game))
    .map((r) => ({
      roomId: r.roomId, game: r.game, host,
      gameName: String(r.gameName || r.game).slice(0, 24), hostName: String(r.hostName || 'Host').slice(0, 12),
      playerCount: count(r.playerCount), maxPlayers: count(r.maxPlayers),
    }));
}

// own() lists this device's LAN addresses; fixed: ask exactly these host:port instead of the subnet
function createFinder({ own, port = 3000, fixed = null }) {
  const peers = new Map(); // host:port -> polls missed
  let sweeping = null, sweptAt = -Infinity;

  async function ask(host, timeout) {
    const rooms = cleanRooms(await getJson(host, '/api/rooms', timeout), host);
    if (rooms) peers.set(host, 0);
    else if (peers.has(host)) {
      const missed = peers.get(host) + 1;
      if (missed >= FORGET_AFTER) peers.delete(host); else peers.set(host, missed);
    }
    return rooms || [];
  }

  function sweep() {
    if (sweeping) return sweeping;
    const todo = fixed ? fixed.slice() : neighbours(own()).map((ip) => ip + ':' + port);
    const worker = async () => { while (todo.length) await ask(todo.pop(), 900); };
    sweeping = Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, worker))
      .then(() => { sweeping = null; sweptAt = Date.now(); });
    return sweeping;
  }

  return {
    // Open rooms on the other devices. now: look for new devices first instead of in the background.
    async rooms(now) {
      if (now) await sweep();
      else if (Date.now() - sweptAt > SWEEP_EVERY_MS) sweep();
      const all = (await Promise.all([...peers.keys()].map((h) => ask(h, 1200)))).flat();
      // A phone on two Wi-Fi bands at once answers at two addresses: list its room once
      const first = new Map();
      for (const r of all) {
        const key = [r.roomId, r.game, r.hostName].join('|');
        if (!first.has(key)) first.set(key, r);
      }
      return [...first.values()];
    },
    // host:port of the device that has this room (a private one too), or null
    async find(roomId) {
      const look = async () => {
        const hosts = [...peers.keys()];
        const has = await Promise.all(hosts.map((h) => getJson(h, '/api/room-exists/' + encodeURIComponent(roomId), 1500)));
        return hosts.find((h, i) => has[i] && has[i].exists === true) || null;
      };
      return (await look()) || (await sweep(), look());
    },
    // A device that asks us for our rooms is one to ask back
    seen(ip) {
      if (fixed || peers.size > 50 || !neighbours(own()).includes(ip)) return;
      const host = ip + ':' + port;
      if (!peers.has(host)) peers.set(host, FORGET_AFTER - 1);
    },
  };
}

module.exports = { createFinder, neighbours, cleanRooms };
