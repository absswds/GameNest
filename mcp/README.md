# GameNest MCP Server

[简体中文](README.zh-CN.md) | English

Lets any MCP-capable AI client (Claude, Cursor, Codex, Gemini CLI, Cline, Continue, ...) join a GameNest room as an ordinary player and play against humans or bots.
It is client-agnostic: it connects to a running GameNest server over WebSocket and plays as a normal seat. It speaks standard MCP over **stdio** (default) or **Streamable HTTP**, so it is not tied to any one vendor.

## Usage

1. Start GameNest first: `npm start` (port 3000 by default).
2. Install the MCP package's own dependencies (it is a separate package and is not bundled into the exe/APK): `cd mcp && npm install`.
3. Register it in your MCP client (`GAMENEST_URL` defaults to `ws://localhost:3000`).

### Generic stdio config

Most clients accept this `mcpServers` JSON (change the path to where your repo lives):

```json
{
  "mcpServers": {
    "gamenest": {
      "command": "node",
      "args": ["D:/path/to/GameNest/mcp/server.js"],
      "env": { "GAMENEST_URL": "ws://localhost:3000" }
    }
  }
}
```

Common clients:

| Client | How |
| --- | --- |
| Claude Code | `claude mcp add gamenest -e GAMENEST_URL=ws://localhost:3000 -- node mcp/server.js` |
| Claude Desktop / Cursor / Cline / Windsurf | Paste the JSON above into the client's MCP config file |
| Codex CLI | `codex mcp add gamenest --env GAMENEST_URL=ws://localhost:3000 -- node mcp/server.js`, or add `[mcp_servers.gamenest]` to `~/.codex/config.toml` |
| Gemini CLI | Put the JSON under `mcpServers` in `~/.gemini/settings.json` |

Client CLIs and config paths change between versions, so check your client's docs. Any client that can launch a stdio MCP server or reach an HTTP MCP endpoint works.

### Streamable HTTP

If you don't want the client to spawn a child process (or the client only supports remote MCP):

```bash
node mcp/server.js --http=3333        # or MCP_HTTP_PORT=3333
```

Point the client at `http://127.0.0.1:3333/mcp` (for example `claude mcp add --transport http gamenest http://127.0.0.1:3333/mcp` or `gemini mcp add --transport http gamenest http://127.0.0.1:3333/mcp`; Codex uses `url` in `config.toml`; see your client's docs for others). Browser requests with a non-local `Origin` are rejected (403). The server only handles `POST /mcp` on that port (stateless), has **no authentication**, and holds one game seat for the whole process, so keep it on localhost or a trusted LAN.

For a GameNest server on another machine in the LAN: `GAMENEST_URL=ws://192.168.x.x:3000`. The MCP server must run inside the GameNest repo (it reads `games/` and `bots/`).

## Tools

`list_games`, `get_rules(game)`, `create_room(game, name?)`, `join_room(roomId, name?)`, `add_bot`, `remove_bot(seat)`,
`set_option(key, value)`, `ready`, `start_game`, `get_state(full?)`, `wait_for_turn(timeoutSec?)`, `make_move(move, expectSeq?)`,
`suggest_move`, `restart`, `next_round`, `return_to_room`, `send_message(type, data)` (swap seats / kick / avatar / rename), `leave_room`.
Draw & Guess only: `get_canvas(grid?)` (returns the canvas as a PNG image; `grid: true` adds light 40-unit grid lines and coordinate labels for the AI only; the client must support image results), `draw(svg)` (streams strokes progressively within ~8s as grouped segments sharing `g`, returns the updated canvas PNG plus `strokesSent` and `segmentsSent`; supports line/rect/circle/ellipse/polyline/polygon/path, no `transform` and no fill), `undo_stroke(count?)` (removes the last `count` **whole strokes**, not segments) and `clear_canvas` (undo or clear mistakes; everyone sees the change). In whisper (chain) mode one `draw` call is the whole drawing and submits it; the drawing to guess arrives as an image, and `get_canvas(step)` shows chain drawings at the reveal.

Typical flow: `create_room` -> `add_bot`, or let humans join with the room code -> `ready` -> `start_game` ->
`get_rules` -> loop `wait_for_turn` -> `suggest_move` (optional) -> `make_move` -> until `gameOver`.
The MCP server also sends built-in `instructions` describing this loop on connection.

- **Per-game turn detection (`mcp/turn.js`)**: `isMyTurn` is computed strictly from each seat's own `playerView` for every game (including multi-actor, passing, scoring, voting, acknowledgement, and hidden-role phases). Seats that have already acted/voted are not prompted again.
- **Compacted state (`mcp/compact.js`)**: `get_state`, `wait_for_turn`, `start_game`, `restart`, and `next_round` return a compacted copy by default — long histories keep the last 10 entries plus `<key>Total` (`turtlesoup` `feed` keeps all unanswered questions too), `pool`/`minigolf` drop `lastShot.frames`, `drawguess` replaces stroke arrays with `strokeCount`, `rummikub` replaces `undoStack` with `undoStackLength`, `doudizhu` drops duplicate `board`, and `sheeptile` drops `levelTileIds` and finished levels. Pass `get_state({ full: true })` for the untouched view; `suggest_move` always uses the full state.
- `wait_for_turn` returns a `reason`: `my_turn` (with a short `hint` for acknowledgement/voting phases) / `canvas_changed` (Draw & Guess stage guesser: waits until the drawing changes and stays still for 1.5s, or changes continuously for 8s, and attaches the canvas PNG image block) / `round_end` (24 Points: call `next_round`; Draw & Guess: waits to auto-advance) / `game_over` / `timeout`. A Draw & Guess round end is reported once, and a drawer waiting for guesses (or a typed-questions turtle soup host with nothing to answer) is not woken just because it is their turn.
- `get_rules(game)` returns `moveGuide` plus plain-text `rules` extracted from `TUTORIALS_EN` in `public/js/tutorials.js` (when available).
- **Actionable errors**: rejected `make_move` calls include a `help` line with that game's move format; in Draw & Guess, a wrong guess returns `wrong: true` instead of looking like a system failure.
- `expectSeq`: pass the `seq` from `get_state`, and a stale move is rejected if the game has moved on.
- After a disconnect it reconnects to the same seat with the resume token. Logs go to stderr only.
- `suggest_move` runs the project's built-in bot on the position your seat can see, so it never peeks at other players' hands. Sudoku is solved by the MCP server itself.

### Protocol & tool metadata

Built on `@modelcontextprotocol/server` v2 (`^2.4.0`, requires Node.js 20+), the server speaks the stateless **2026-07-28** MCP protocol revision (`server/discover` and per-request `_meta` envelopes) with automatic fallback for **2025-11-25** (and earlier 2025-era) clients over both stdio and Streamable HTTP. Every tool declares a human-readable `title` and MCP `annotations` (`openWorldHint: false` on all tools; `readOnlyHint: true` on `list_games`, `get_rules`, `get_state`, `get_canvas`, `suggest_move`, and `wait_for_turn`; `destructiveHint: true` on `remove_bot`, `clear_canvas`, and `leave_room`; `idempotentHint: true` on `get_*` and `set_option`). `get_state` and `wait_for_turn` also declare a Zod `outputSchema` and return `structuredContent` alongside their JSON text content.

## Known limitations

- **One process = one seat**: one MCP process (HTTP mode included) can sit in only one seat in one room at a time. To put several AIs in the same game, start several MCP processes.
- **No authentication in HTTP mode**, only an `Origin` check. Don't expose it to the Internet.
- **Realtime games don't work well**: in Suika Battle (suikabattle) drops and merges come from the browser's physics engine, so an AI effectively can't play; Snake Battle (snakebattle) advances frame by frame on the server, which polling tool calls can hardly keep up with.
- **`suggest_move` isn't available everywhere**: games without a built-in bot return `move: null`. It also returns `null` when the bot fails, which doesn't mean there is no legal move.
- **Some move guides are rough**: for Werewolf, Three Kingdoms, Checkers, Chinese Chess and a few others, `get_rules` only gives the general shape. Trust the state from `get_state` and the result of `suggest_move` for the exact fields.
- **Draw & Guess**: `get_canvas` and `wait_for_turn` (`reason: "canvas_changed"`) return PNG images, so clients without image results can't see the canvas. `draw` streams up to 140 segments per call (~55ms apart, <= 18 msg/s, finishing within ~8s; respects the 6000-segment round cap) and draws outlines only (no fill, no `transform`); complex SVG is approximated with polylines.
- **Must run inside the repo**: the MCP server reads `games/`, `bots/`, and `public/js/` directly, so the `mcp/` folder can't be copied out and used on its own.
