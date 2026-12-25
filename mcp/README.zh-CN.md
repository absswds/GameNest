# GameNest MCP Server

简体中文 | [English](README.md)

让任意支持 MCP 的 AI 客户端（Claude、Cursor、Codex、Gemini CLI、Cline、Continue 等）作为一个普通玩家加入 GameNest 房间，和真人或电脑同局对战。
它不绑定任何一家客户端：通过 WebSocket 连接正在运行的 GameNest 服务器，以普通座位身份出招，对外提供标准 MCP，支持 **stdio**（默认）和 **Streamable HTTP** 两种传输。

## 使用

1. 先启动 GameNest：`npm start`（默认 :3000）。
2. 安装 MCP 自己的依赖（独立的包，不会打进 exe/APK）：`cd mcp && npm install`。
3. 在你的 MCP 客户端里注册（`GAMENEST_URL` 默认 `ws://localhost:3000`）。

### 通用 stdio 配置

绝大多数客户端都接受下面这种 `mcpServers` JSON（路径改成你的仓库位置）：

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

常见客户端：

| 客户端 | 做法 |
| --- | --- |
| Claude Code | `claude mcp add gamenest -e GAMENEST_URL=ws://localhost:3000 -- node mcp/server.js` |
| Claude Desktop / Cursor / Cline / Windsurf | 把上面的 JSON 放进各自的 MCP 配置文件 |
| Codex CLI | `codex mcp add gamenest --env GAMENEST_URL=ws://localhost:3000 -- node mcp/server.js`，或写入 `~/.codex/config.toml` 的 `[mcp_servers.gamenest]` |
| Gemini CLI | 把 JSON 放进 `~/.gemini/settings.json` 的 `mcpServers` |

各客户端的命令和配置位置会随版本变化，以其官方文档为准；只要它能启动一个 stdio MCP 服务或连接一个 HTTP MCP 地址即可。

### HTTP 模式（Streamable HTTP）

不想让客户端拉起子进程（或客户端只支持远程 MCP）时：

```bash
node mcp/server.js --http=3333        # 或 MCP_HTTP_PORT=3333
```

客户端连接 `http://127.0.0.1:3333/mcp`（例如 `claude mcp add --transport http gamenest http://127.0.0.1:3333/mcp`、`gemini mcp add --transport http gamenest http://127.0.0.1:3333/mcp`；Codex 在 `config.toml` 里用 `url`，其他客户端见各自文档）。带非本机 `Origin` 的浏览器请求会被拒绝（403）。服务只监听该端口的 `POST /mcp`（无状态），**没有鉴权**，整个进程只占一个游戏座位，请只在本机或可信局域网使用。

连接局域网内别的机器上的服务器：`GAMENEST_URL=ws://192.168.x.x:3000`。MCP 服务必须在 GameNest 仓库内运行（会读取 `games/`、`bots/`）。

## 工具

`list_games`, `get_rules(game)`, `create_room(game, name?)`, `join_room(roomId, name?)`, `add_bot`, `remove_bot(seat)`,
`set_option(key, value)`, `ready`, `start_game`, `get_state(full?)`, `wait_for_turn(timeoutSec?)`, `make_move(move, expectSeq?)`,
`suggest_move`, `restart`, `next_round`, `return_to_room`, `send_message(type, data)`（换座/踢人/头像/改名）, `leave_room`.
画我猜专用：`get_canvas(grid?)`（返回画布 PNG 图片；`grid: true` 在图片上叠加 40 单位淡色网格与坐标数字，仅 AI 可见，需客户端支持图片返回）、`draw(svg)`（画家用 SVG 分段流式作画，约 8s 内完成，每笔共用一个 `g` 编号，返回最新画布 PNG 以及 `strokesSent`、`segmentsSent`；支持 line/rect/circle/ellipse/polyline/polygon/path，不支持 transform 和填充）、`undo_stroke(count?)`（按**整笔**撤销最近 `count` 笔，不是按笔段）、`clear_canvas`（画错了撤销或清空，所有人同步看到）。传话（whisper）模式下一次 `draw` 就是整幅画并直接提交；要猜的画以图片返回，揭示阶段用 `get_canvas(step)` 看链上的画。

典型流程：`create_room` -> `add_bot` 或让真人用房间号加入 -> `ready` -> `start_game` ->
`get_rules` -> 循环 `wait_for_turn` -> `suggest_move`（可选）-> `make_move` -> 直到 `gameOver`。
连接时 MCP 服务会通过 `instructions` 给出这段流程指引。

- **精确回合判定（`mcp/turn.js`）**：按每款游戏的 `handleMove` 和 `playerView` 判定 `isMyTurn`（覆盖多人同时操作、换牌、计分、投票、确认继续、隐藏身份等阶段），已行动/已投票的座位不会重复提示。
- **状态瘦身（`mcp/compact.js`）**：`get_state`、`wait_for_turn`、`start_game`、`restart`、`next_round` 默认返回压缩后的副本——长历史只保留最后 10 条及 `<key>Total`（海龟汤 `feed` 会额外保留所有未回答问题），`pool`/`minigolf` 去掉 `lastShot.frames`，`drawguess` 把笔画数组换成 `strokeCount`，`rummikub` 把 `undoStack` 换成 `undoStackLength`，`doudizhu` 去掉重复的 `board`，`sheeptile` 去掉 `levelTileIds` 和已过关层级。需要原始完整状态可传 `get_state({ full: true })`；`suggest_move` 始终使用完整状态。
- `wait_for_turn` 的 `reason`：`my_turn`（确认/投票等阶段附带简短 `hint`）/ `canvas_changed`（画我猜舞台模式猜词方：画面变化后静止 1.5s 或连续变化 8s 时唤醒，并直接附带画布 PNG 图片）/ `round_end`（24 点调用 `next_round`；画我猜等待自动进入下一轮）/ `game_over` / `timeout`。画我猜的回合结束只通知一次；画家在等别人猜时（或打字版海龟汤的主持人没有待回答问题时）不会仅因为「轮到自己」就被唤醒。
- `get_rules(game)` 除 `moveGuide` 外还会附带从 `public/js/tutorials.js` 的 `TUTORIALS_EN` 提取的纯文本 `rules`（若有）。
- **可执行报错**：`make_move` 被拒绝时附带 `help`（该游戏的出招格式）；画我猜猜错时返回 `wrong: true`，不会被当成系统故障。
- `expectSeq`：传入 `get_state` 的 `seq`，局面已变化时拒绝过期出招。
- 断线会用 resume token 自动重连原座位。日志只写 stderr。
- `suggest_move` 用项目内置电脑算法在你这个座位看得到的局面上给建议，不会偷看别人的手牌；数独由 MCP 自己解当前盘面。

### 协议版本与工具标注

服务基于 `@modelcontextprotocol/server` v2（`^2.4.0`，需 Node.js 20+），在 stdio 与 Streamable HTTP 下均支持无状态的 **2026-07-28** MCP 协议（`server/discover` 与逐请求 `_meta` 信封），并自动兼容 **2025-11-25** 及早期 2025 客户端。所有工具均附带人类可读的 `title` 与 MCP `annotations`（全部工具 `openWorldHint: false`；`list_games`、`get_rules`、`get_state`、`get_canvas`、`suggest_move`、`wait_for_turn` 标注 `readOnlyHint: true`；`remove_bot`、`clear_canvas`、`leave_room` 标注 `destructiveHint: true`；`get_*` 与 `set_option` 标注 `idempotentHint: true`）。`get_state` 和 `wait_for_turn` 还声明了 Zod `outputSchema`，并在返回文本内容的同时返回 `structuredContent`。

## 已知限制

- **一个进程只占一个座位**：同一个 MCP 进程（包括 HTTP 模式）同一时间只能在一个房间坐一个座位；想让多个 AI 同局，要启动多个 MCP 进程。
- **HTTP 模式没有鉴权**，只校验 `Origin`；不要暴露到公网。
- **实时游戏不适合**：合成大西瓜对战（suikabattle）的落点和合成由浏览器物理引擎生成，AI 实际上没法玩；贪吃蛇（snakebattle）由服务器按帧推进，靠轮询工具调用很难跟上节奏。
- **`suggest_move` 不是每款都有**：没有内置电脑的游戏返回 `move: null`；电脑出错时也返回 `null`，不代表无路可走。
- **部分招式说明较粗**：狼人杀、三国杀、跳棋、象棋等的 `get_rules` 只给出大致格式，准确字段以 `get_state` 的状态和 `suggest_move` 的返回为准。
- **画我猜**：`get_canvas` 和 `wait_for_turn`（`reason: "canvas_changed"`）返回 PNG 图片，客户端不支持图片结果时看不到画面；`draw` 每次最多发送 140 段（间隔约 55ms，<= 18 条/秒，约 8s 内完成，并受每回合 6000 段上限保护），只画线条（无填充、无 `transform`），复杂 SVG 会被近似成折线。
- **必须在仓库内运行**：MCP 会直接读取 `games/`、`bots/`、`public/js/`，不能单独拷走 `mcp/` 目录使用。
