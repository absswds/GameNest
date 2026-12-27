// A log full of things that must not get into the report of `gamenest doctor`, for the user mike on the computer mikes-nas
const assert = require('node:assert/strict');

const PRIVATE = ['mike', 'Mike', '203.0.113.77', '2001:db8', '8a2e', 'sk-abcdefghijklmnop', 'ghp_abcdefghijklmnop', 'eyJhbGci', 'hunter2', 'letmein', '8812',
  'postgres-secret', '小明', '阿姨', '晚上吃什么', '好的呀', 'dinner', 'QK7P', '0123456789abcdef0123456789abcdef01234567',
  'Rowan', 'blue door', 'plum-sky', '203.0.113.21'];
const USEFUL = ['EADDRINUSE', '0.0.0.0:3000', 'server.js:12:3', '192.168.1.20', '[GameNest] ', "Cannot find module './games/uno.js'", 'TypeError'];

exports.privateLog = (home) => `Server error: listen EADDRINUSE: address already in use 0.0.0.0:3000
    at Server.<anonymous> (/home/mike/gamenest/server.js:12:3)
    at open (${home}/games/uno.js:1:1)
    at C:\\Users\\mike\\AppData\\gamenest\\server.js:12:3
Error: Cannot find module './games/uno.js'
[GameNest] listening on http://192.168.1.20:3000, seen from origin203.0.113.21 and @203.0.113.21 and 2001:db8:85a3::8a2e:370:7334
player Rowan joined the room
Rowan: meet by the blue door
room passphrase is plum-sky
origin203.0.113.21
@203.0.113.21
connection from 203.0.113.77:51234, 2001:db8:85a3::8a2e:370:7334 and 192.168.1.20
OPENAI_API_KEY=sk-abcdefghijklmnop1234567890
MY_SETTING=letmein
  "github_token": "ghp_abcdefghijklmnop1234567890abcdef"
using ghp_abcdefghijklmnop1234567890abcdef now
Authorization: Bearer eyJhbGci.eyJzdWIi.c2ln
fetch https://admin:hunter2@example.com/list?key=letmein&x=1
DATABASE_URL=postgres-secret
session 0123456789abcdef0123456789abcdef01234567
room password: 8812
playerName: 小明
player=阿姨
chat: 晚上吃什么
SyntaxError: Unexpected token '晚', "晚上吃什么" is not valid JSON
SyntaxError: Unexpected token 'x', "x module EHELLO: "好的呀" ok" is not valid JSON
SyntaxError: Unexpected string "what is for dinner
[game=uno actor=1 room=QK7P] Bot exception: x
TypeError: state.x is not a function
saved by mike on mikes-nas, Mike
`;
exports.checkReport = (report, home) => {
  for (const word of PRIVATE) assert.ok(!report.includes(word), `the report shows ${word}:\n${report}`);
  assert.ok(!report.includes(home), report);
  for (const word of USEFUL) assert.ok(report.includes(word), `the report lost ${word}:\n${report}`);
};
