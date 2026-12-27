<div align="center">

<img src="docs/media/banner.jpg" alt="GameNest" width="100%" />

# GameNest

**51 款断网也能玩的局域网棋牌、麻将、聚会、运动与实时对战游戏——一台手机或电脑开服，其他人扫码用浏览器即刻开玩。**

🚀 **[在线试玩](https://play.jntmkun.cv)** · 📦 **[下载安卓 APK / Windows 独立版](https://github.com/absswds/GameNest/releases/latest)** · 📖 **[English](README.md)**

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/absswds/GameNest/actions/workflows/ci.yml/badge.svg)](https://github.com/absswds/GameNest/actions/workflows/ci.yml)
[![Android APK](https://github.com/absswds/GameNest/actions/workflows/android-apk.yml/badge.svg)](https://github.com/absswds/GameNest/actions/workflows/android-apk.yml)
[![Games](https://img.shields.io/badge/Games-51-blue.svg)](#游戏列表)
[![Offline](https://img.shields.io/badge/Network-LAN%20%2F%20Offline-orange.svg)](#核心亮点)

</div>

> **为什么做 GameNest？** 起因很简单：和朋友坐飞机时几个小时没网，手机里的游戏要么得联网要么只能单机。于是做了一台手机开热点当主机、其他人扫码进浏览器就能开黑的局域网桌游房，后来也成了宿舍、聚会、家庭和课堂的常备工具。

## 核心亮点

- **全程断网可用**：飞机、高铁、露营、地下室都行。一台手机开热点或连同一 WiFi 即可，无账号、无广告、不收集数据。
- **只需一台设备装服务端**：支持 Android APK、Windows 独立 `.exe` 或 Node.js 启动。其他人扫码、输房间号或点大厅局域网列表，用浏览器直接进；两台手机都装了 App 时，大厅里能互相看到房间。安卓主机切到别的 App 或锁屏，房间照样在线，通知里能看到轮到谁。
- **51 款游戏 + 独立 AI 难度**：覆盖棋盘、扑克、麻将、派对、推理、脑力竞速、运动竞技和实时对战；每个 AI 座位可单独设简单 / 普通 / 困难难度（21 款棋牌另有「噩梦」档），支持多款单人练习，内置 20 个动物插画头像。
- **真隐藏信息 + 断线秒回**：手牌、身份等私密信息只发给本人，抓包也看不到；锁屏或误关页面后，大厅返回卡片一键回到原座位。
- **6 种语言、深浅色 & 轻量技术栈**：界面、动画教学卡与规则教程支持简体中文、繁體中文、English、日本語、한국어、Español，基于 Express 4 + `ws` + 原生 JS（无需构建），扩展新游戏很轻松。
- **AI 也能入座打牌**：可选 MCP 服务（`mcp/`），支持 Claude、Cursor、Codex 等 AI 作为普通玩家加入对局，见 [mcp/README.zh-CN.md](mcp/README.zh-CN.md)。

## 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/lobby.png" alt="GameNest 桌面大厅" width="100%" /><br />
      <sub><b>桌面大厅与局域网房间列表</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/room.png" alt="带二维码的等待房间" width="100%" /><br />
      <sub><b>带二维码的等待房间</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/game-mahjong.png" alt="3D 麻将桌" width="100%" /><br />
      <sub><b>3D 麻将桌</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/game-pool.png" alt="台球全屏横屏对局" width="100%" /><br />
      <sub><b>横屏全屏对局（台球）</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/join-flow.gif" alt="创建和加入房间流程" width="100%" /><br />
      <sub><b>创建与扫码加入流程</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/android-host.jpg" alt="手机端同 WiFi 加入地址" width="240" /><br />
      <sub><b>Android 主机端（热点 / 同 WiFi 加入地址）</b></sub>
    </td>
  </tr>
</table>

## 快速开始

### 一键安装

macOS、Linux、NAS：

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | sh
```

Windows（在 PowerShell 里运行）：

```powershell
irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

想先看脚本内容，可以打开这个文件：[`install.sh`](install.sh) 或 [`install.ps1`](install.ps1)。macOS、Linux、NAS 上有 Docker 就用 Docker，没有就用 Node.js 18+；Windows 上会下载 `GameNest-Windows.exe`。都不需要管理员权限。

Windows 问要不要允许访问网络时，只勾“专用网络”再点允许。之后手机还是连不上，就到 Windows 的网络设置里，把家里的 Wi-Fi 改成“专用网络”。

`GameNest-Windows.exe` 还没有代码签名，Windows 或杀毒软件可能会提醒或拦住它。不放心的话，装好 Node.js 18+ 后改用 `npx gamenest`，不需要这个程序。

装完会显示一个二维码，手机扫了就能玩。以后用 `gamenest` 启动，`gamenest stop` 关闭，`gamenest update` 更新，`gamenest uninstall` 卸载。提示文字跟着系统语言走；想自己指定语言和端口，就设 `GAMENEST_LANG`（`zh`、`zh-Hant`、`en`、`ja`、`ko`、`es`）和 `GAMENEST_PORT`。

打不开、连不上时，运行 `gamenest doctor`（用 npx 的话是 `npx gamenest doctor`）。它逐项检查，告诉你哪里有问题、怎么修，再存一份可以发给 AI 的报告。报告会尽量去掉用户名、公网 IP、密钥和玩家名字，发出去前自己再看一眼；它只检查，不改设置，也不上传。

其他语言的安装说明：[繁體中文](docs/install/zh-Hant.md) · [日本語](docs/install/ja.md) · [한국어](docs/install/ko.md) · [Español](docs/install/es.md)

### 方式一：直接下载开玩（免配环境）

- **Android / Windows**：前往 [GitHub Releases](https://github.com/absswds/GameNest/releases/latest) 下载最新安卓 APK 或 `GameNest-Windows.exe`。
- **在线试玩**：直接在浏览器打开 **[在线试玩](https://play.jntmkun.cv)**。

### 方式二：Docker 运行（适合 NAS / 自部署）

```bash
docker run -d --name gamenest -p 3000:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest
```

或使用仓库里的 [`compose.yaml`](compose.yaml)：

```bash
docker compose up -d
```

启动后在浏览器访问 `http://<NAS或主机IP>:3000` 即可开房（二维码和分享链接会自动使用你访问时所用的地址）。

在主机上用 `http://localhost:3000` 开房时，容器不知道主机的局域网地址，房间里会提示换个地址打开。想让它直接显示二维码，就在启动时加上主机的地址和端口：

```bash
docker run -d --name gamenest -p 3000:3000 -e GAMENEST_URL=http://192.168.1.20:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest
```

> **注意：** 房间状态保存在内存中，**重启容器会清空正在玩的房间**。本服务面向家庭、宿舍等局域网环境，**不要直接开放到公网**。

### 方式三：一条命令 npx（需 Node.js 18+）

```bash
npx gamenest
```

浏览器会自动打开大厅，终端里会印出给其他人用的地址。

> 玩起来了？给仓库点个 ⭐，能让更多人找到它。

### 方式四：源码运行（需 Node.js 18+）

```bash
npm install
npm start
```

主机打开 `http://localhost:3000`，同一 WiFi 或热点下的其他手机、平板或电脑访问 `http://<主机IP>:3000`（或直接扫码加入）。若 `3000` 端口被占用，服务端会自动顺延到下一个可用端口并在控制台打印；也可通过 `PORT=xxxx` 指定。

**开局流程：** 启动主机 → 大厅选游戏开房 → 分享二维码或房间号 → 调座位 / 加 AI / 准备并开战！

## 游戏列表

| 分类 | 数量 | 游戏 |
| --- | :---: | --- |
| **棋盘对弈** | 11 | 井字棋、五子棋、中国象棋、国际象棋、西洋跳棋、四子棋、黑白棋、围棋 9路、战舰、斗兽棋、墙棋 |
| **牌桌竞技** | 12 | 德州扑克、斗地主、跑得快、掼蛋、麻将（四川 / 广东）、大老二、红心大战、二十一点、达芬奇密码、魔力桥、骗子酒馆、三国身份局 |
| **派对同乐** | 17 | 大富翁、飞行棋、UNO、爆炸猫、狼人杀、谁是卧底、你画我猜、快问快答、大话骰、抽鬼牌、数字炸弹、真心话大冒险、手速大比拼、你比我猜、海龟汤、内鬼疑云、接头暗号 |
| **脑力闯关** | 5 | 羊了个羊、24点、数独、2048、扫雷竞速 |
| **实时对战** | 3 | 合成大西瓜、贪吃蛇大乱斗、泡泡吞吞 |
| **运动竞技** | 3 | 台球（中式八球 / 斯诺克）、桌上冰球、迷你高尔夫 |

## 常用命令

```bash
npm start             # 启动局域网服务器
npm test              # 运行回归测试
npm run check         # 检查项目 JavaScript 语法
npm run test:monopoly # 运行大富翁专项测试
npm run build:desktop # 构建 Windows 独立运行包
```

GitHub Actions 会自动执行 `npm run check` 与 `npm test`（含 MCP 服务端测试）。

<details>
<summary><b>平台说明与仓库结构</b>（开发者 / 自部署参考）</summary>

### 平台说明

- **浏览器主机**：需要 Node.js `18+`，HTTP 与 WebSocket 共用 `3000` 端口，适合电脑、教室与家庭局域网。
- **Android 主机**：通过 `nodejs-mobile` + WebView 包装同一套 Node.js 服务。执行 `cd android` 与 `.\copy-nodejs-project.ps1` 后，用 Android Studio 打开 `android/` 运行即可，完整说明见 [android/SETUP.md](android/SETUP.md)。

### 仓库结构

```text
.
|-- server.js                 # Express + WebSocket 服务端、房间管理、消息路由、AI 调度
|-- desktop-entry.js          # 桌面启动器（pkg 入口）
|-- startup-port.js           # 端口重试辅助
|-- lan-peers.js              # 查找同一 Wi-Fi 里其他设备开的房间
|-- games/                    # 游戏规则与状态流转
|-- bots/                     # AI 走法生成
|-- lang/                     # 服务端文本
|-- public/                   # 大厅、游戏壳、渲染器、样式、资源
|-- scripts/                  # 检查和维护脚本
|-- tests/                    # node:test 回归测试
|-- android/                  # Android Studio 包装工程
|-- mcp/                      # 可选 MCP 服务：让 AI 作为玩家加入房间
`-- docs/                     # 架构与发布文档
```

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 服务端、WebSocket 与渲染器流程
- [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) — 新增游戏检查清单与贡献指南
- [mcp/README.zh-CN.md](mcp/README.zh-CN.md) — 让 Claude、Cursor、Codex、Gemini CLI 等 MCP 客户端加入房间
- [docs/releases/](docs/releases/) — 各版本发布说明

</details>

## 参与贡献与协议

欢迎提交 bug 修复、规则修正、AI 优化、渲染打磨与新游戏，建议先阅读 [CONTRIBUTING.md](.github/CONTRIBUTING.md)。

基于 [Apache-2.0](LICENSE) 协议开源。如果 GameNest 让你的聚会更开心，欢迎点个 ⭐ 支持一下！
