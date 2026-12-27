# 安裝 GameNest

[English](../../README.md#quick-start) · [简体中文](../../README.zh-CN.md#快速开始) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [Español](es.md)

一台電腦或 NAS 開服，同一個 Wi-Fi 裡的手機掃 QR Code 就能一起玩。

## 一鍵安裝

macOS / Linux / NAS：

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | sh
```

有 Docker 就用 Docker，沒有就用 Node.js 18 或更新的版本。兩樣都沒有時，會告訴你去哪裡安裝。

Windows (PowerShell)：

```powershell
irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

會下載 `GameNest-Windows.exe`，核對檔案後裝進你自己的資料夾。

都不需要管理員權限。想先看指令碼內容，可以打開這個檔案：[`install.sh`](../../install.sh) 或 [`install.ps1`](../../install.ps1)。

## 裝好以後

畫面上會出現 QR Code，手機連同一個 Wi-Fi 後掃一下就能玩。Windows 問要不要允許存取網路時，只勾「私人網路」再按允許。之後手機還是連不上，就到 Windows 的網路設定裡，把家裡的 Wi-Fi 改成「私人網路」。

| 想做的事 | 指令 |
| --- | --- |
| 啟動 | `gamenest` |
| 關閉 | `gamenest stop` |
| 更新 | `gamenest update` |
| 檢查哪裡出了問題 | `gamenest doctor` |
| 解除安裝 | `gamenest uninstall` |

`gamenest doctor` 會存一份可以發給 AI 的報告。它會盡量去掉名字、公網 IP 和金鑰，發出去前自己再看一眼。

關閉和更新都會清空正在玩的房間。

## 語言和連接埠

提示文字跟著系統語言走，連接埠預設是 3000，被占用就往後找。也可以自己指定：

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | GAMENEST_LANG=zh-Hant GAMENEST_PORT=3100 sh
```

```powershell
$env:GAMENEST_LANG = 'zh-Hant'; $env:GAMENEST_PORT = 3100; irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

## 其他方式

- Android 手機開服：到 [GitHub Releases](https://github.com/absswds/GameNest/releases/latest) 下載 APK。
- Docker： `docker run -d --name gamenest -p 3000:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest`
- Node.js 18+： `npx gamenest`

GameNest 是給家裡、宿舍這類區域網路用的，不要直接開放到網際網路。
