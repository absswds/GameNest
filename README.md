<div align="center">

<img src="docs/media/banner.jpg" alt="GameNest" width="100%" />

# GameNest

**51 offline LAN board, card, mahjong, party, sports, and real-time games — one phone or PC hosts, everyone else scans a QR code and plays in the browser.**

🚀 **[Live Demo](https://play.jntmkun.cv)** · 📦 **[Download APK / Windows EXE](https://github.com/absswds/GameNest/releases/latest)** · 📖 **[简体中文](README.zh-CN.md)**

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/absswds/GameNest/actions/workflows/ci.yml/badge.svg)](https://github.com/absswds/GameNest/actions/workflows/ci.yml)
[![Android APK](https://github.com/absswds/GameNest/actions/workflows/android-apk.yml/badge.svg)](https://github.com/absswds/GameNest/actions/workflows/android-apk.yml)
[![Games](https://img.shields.io/badge/Games-51-blue.svg)](#game-catalog)
[![Offline](https://img.shields.io/badge/Network-LAN%20%2F%20Offline-orange.svg)](#highlights)

</div>

> **Why GameNest?** It started on a long flight with friends — hours with no internet and every game on our phones needed data or was single-player. One phone hotspot + browser QR join turned it into our go-to for dorms, parties, classrooms, and family nights.

## Highlights

- **100% offline-ready**: Runs over a phone hotspot or local WiFi with zero internet, zero accounts, and zero ads.
- **Host once, play anywhere**: Host from an Android APK, a Windows standalone `.exe`, or Node.js. Players just scan a QR code, enter a room code, or tap the LAN room list in any browser; two phones with the app see each other's rooms in the lobby. An Android host can switch apps or lock the screen: the room stays online, and the notification shows whose turn it is.
- **51 games & per-bot AI**: Covers board, poker, mahjong, party, social deduction, puzzle races, sports, and real-time battles — with per-seat Easy / Normal / Hard bots (plus Nightmare in 21 strategy and card games), solo practice modes, and 20 illustrated animal avatars.
- **True hidden info & instant resume**: Hands and secret roles are sent only to their owner. If you lock your phone or close the tab, the lobby resume card puts you right back in your seat.
- **Six languages, light & dark, zero-build stack**: UI, animated rule demos and tutorials in English, Simplified and Traditional Chinese, Japanese, Korean and Spanish, built on Express 4, `ws`, and vanilla JS so adding a game is straightforward.
- **AI agents can play too**: Optional MCP server (`mcp/`) lets Claude, Cursor, Codex, and other agents join any room as a normal player. See [mcp/README.md](mcp/README.md).

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/lobby.en.png" alt="GameNest desktop lobby" width="100%" /><br />
      <sub><b>Desktop Lobby & LAN Room List</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/room.en.png" alt="Waiting room with QR join" width="100%" /><br />
      <sub><b>Waiting Room with QR Code Join</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/game-mahjong.en.png" alt="3D Mahjong table" width="100%" /><br />
      <sub><b>3D Mahjong Table</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/game-pool.en.png" alt="Pool in fullscreen landscape" width="100%" /><br />
      <sub><b>Fullscreen Landscape Gameplay (Pool)</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/join-flow.gif" alt="Create and join flow" width="100%" /><br />
      <sub><b>Create & Scan-to-Join Flow</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/android-host.en.jpg" alt="Mobile same-WiFi host address" width="240" /><br />
      <sub><b>Android Host (Hotspot / Same-WiFi Address)</b></sub>
    </td>
  </tr>
</table>

## Quick Start

### One-command install

macOS, Linux, NAS:

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

Want to read the script first? Open [`install.sh`](install.sh) or [`install.ps1`](install.ps1). On macOS, Linux and NAS it uses Docker if you have it, otherwise Node.js 18+; on Windows it downloads `GameNest-Windows.exe`. No administrator rights needed.

When Windows asks about network access, tick only "Private networks" and choose Allow. If phones still cannot connect, set your home Wi-Fi to "Private network" in the Windows network settings.

`GameNest-Windows.exe` is not code-signed yet, so Windows or your antivirus may warn about it or block it. If you would rather not run it, install Node.js 18+ and use `npx gamenest` instead.

At the end you get a QR code for the phones. Later, `gamenest` starts it, `gamenest stop` stops it, `gamenest update` updates it and `gamenest uninstall` removes it. The messages follow your system language; `GAMENEST_LANG` (`zh`, `zh-Hant`, `en`, `ja`, `ko`, `es`) and `GAMENEST_PORT` override the language and the port.

If it does not start or phones cannot connect, run `gamenest doctor` (with npx: `npx gamenest doctor`). It checks one thing after another, says what is wrong and how to fix it, and saves a report for an AI chat. It takes out user names, public IPs, keys and player names as well as it can, so read the report before you send it. It only looks, changes no settings and uploads nothing.

Install guide in other languages: [繁體中文](docs/install/zh-Hant.md) · [日本語](docs/install/ja.md) · [한국어](docs/install/ko.md) · [Español](docs/install/es.md)

### Option 1: Ready-to-run builds (No Node.js needed)

- **Android / Windows**: Download the latest APK or `GameNest-Windows.exe` from [GitHub Releases](https://github.com/absswds/GameNest/releases/latest).
- **Try online**: Open the **[Live Demo](https://play.jntmkun.cv)** right in your browser.

### Option 2: Docker (NAS / Self-hosting)

```bash
docker run -d --name gamenest -p 3000:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest
```

Or use [`compose.yaml`](compose.yaml):

```bash
docker compose up -d
```

Open `http://<nas-or-host-ip>:3000` in your browser (room QR codes and share links automatically use the address you open).

If you open a room on the host itself with `http://localhost:3000`, the container does not know the local network address of the host, and the room tells you to open it with another address. To get the QR code there too, pass the address and port of the host:

```bash
docker run -d --name gamenest -p 3000:3000 -e GAMENEST_URL=http://192.168.1.20:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest
```

> **Notes:** Rooms are stored in memory, so **restarting the container clears any active rooms**. GameNest is built for trusted LAN / home Wi-Fi play — **do not expose it directly to the public internet**.

### Option 3: One command with npx (Node.js 18+)

```bash
npx gamenest
```

The lobby opens in your browser, and the terminal prints the address for everyone else.

> Got a game going? A ⭐ on this repo helps other people find it.

### Option 4: Run from source (Node.js 18+)

```bash
npm install
npm start
```

Open `http://localhost:3000` on the host machine, and let friends on the same WiFi or hotspot open `http://<host-ip>:3000` (or scan the room QR code). If port `3000` is busy, GameNest automatically picks the next free port and prints it; set `PORT=xxxx` to override.

**How a match works:** Start the host → pick a game & create a room → share the QR code or room code → adjust seats/bots, ready up, and play!

## Game Catalog

| Category | Count | Games |
| --- | :---: | --- |
| **Board Games** | 11 | Tic Tac Toe, Gomoku, Chinese Chess, Chess, Checkers, Connect Four, Reversi, Go 9x9, Battleship, Jungle Chess, Wall Race |
| **Cards & Tiles** | 12 | Texas Hold'em, Dou Dizhu, Run Fast, Guandan, Mahjong (Sichuan & Cantonese), Big Two, Hearts, Blackjack, Davinci Code, Rummikub, Liar's Bar, Three Kingdoms Showdown |
| **Party** | 17 | Monopoly, Flight Chess (Ludo), UNO, Exploding Kittens, Werewolf, Who Is the Undercover, Draw & Guess, Quick Quiz, Liars Dice, Old Maid, Number Bomb, Truth or Dare, Reflex Party, Charades, Mystery Soup, The Mole, Code Contact |
| **Puzzle** | 5 | Sheep Tile, 24 Game, Sudoku, 2048, Minesweeper Race |
| **Real-time** | 3 | Suika Battle, Snake Battle, Bubble Gulp |
| **Sports** | 3 | Pool (Chinese 8-Ball & Snooker), Air Hockey, Mini Golf |

## Commands

```bash
npm start             # start the LAN server
npm test              # run regression tests
npm run check         # syntax-check project JavaScript
npm run test:monopoly # run focused Monopoly tests
npm run build:desktop # build Windows standalone exe
```

CI runs `npm run check` and `npm test` (including MCP server tests) on GitHub Actions.

<details>
<summary><b>Platform Notes & Repository Layout</b> (for contributors & self-hosters)</summary>

### Platform Notes

- **Browser host**: Requires Node.js `18+`. HTTP and WebSocket share port `3000`. Best fit for laptops, classrooms, and home LAN play.
- **Android host**: Wraps the same Node.js server with `nodejs-mobile` and a WebView. Run `cd android` then `.\copy-nodejs-project.ps1`, and open `android/` in Android Studio. See [android/SETUP.md](android/SETUP.md).

### Repository Layout

```text
.
|-- server.js                 # Express + WebSocket server, rooms, routing, bots
|-- desktop-entry.js          # desktop launcher (pkg entry)
|-- startup-port.js           # port-retry helper
|-- lan-peers.js              # finds rooms on other devices of the same Wi-Fi
|-- games/                    # game rules and state transitions
|-- bots/                     # AI move generators
|-- lang/                     # server-side text packs
|-- public/                   # browser lobby, game shell, renderers, styles, assets
|-- scripts/                  # smoke checks and maintenance helpers
|-- tests/                    # node:test regression suites
|-- android/                  # Android Studio wrapper project
|-- mcp/                      # optional MCP server for AI players
`-- docs/                     # architecture and release notes
```

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — server, WebSocket, and renderer flow
- [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) — new-game checklist & contribution guide
- [mcp/README.md](mcp/README.md) — connect Claude, Cursor, Codex, or Gemini CLI to a room
- [docs/releases/](docs/releases/) — version release notes

</details>

## Contributing & License

Bug reports, rules fixes, AI improvements, renderer polish, and new games are welcome — start with [CONTRIBUTING.md](.github/CONTRIBUTING.md).

Released under the [Apache-2.0](LICENSE) License. If GameNest saved your game night, please ⭐ the repo so others can find it!
