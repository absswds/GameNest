# GameNest のインストール

[English](../../README.md#quick-start) · [简体中文](../../README.zh-CN.md#快速开始) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [Español](es.md)

パソコンか NAS で起動すれば、同じ Wi-Fi のスマホから QR コードを読み取って一緒に遊べます。

## コマンド一つでインストール

macOS / Linux / NAS：

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | sh
```

Docker があれば Docker を、なければ Node.js 18 以降を使います。どちらもないときは、入手先を表示します。

Windows (PowerShell)：

```powershell
irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

`GameNest-Windows.exe` をダウンロードし、ファイルを確認してから自分のフォルダーに入れます。

管理者権限は要りません。先にスクリプトの中身を見たいときは、[`install.sh`](../../install.sh) か [`install.ps1`](../../install.ps1) を開いてください。

## インストールしたあと

画面に QR コードが出ます。スマホを同じ Wi-Fi につないで読み取れば遊べます。ネットワークへのアクセスについて Windows に聞かれたら、「プライベート ネットワーク」だけにチェックを入れて許可してください。それでもスマホからつながらないときは、Windows のネットワーク設定で家の Wi-Fi を「プライベート ネットワーク」にしてください。

| したいこと | コマンド |
| --- | --- |
| 起動 | `gamenest` |
| 終了 | `gamenest stop` |
| 更新 | `gamenest update` |
| 調子が悪いときに調べる | `gamenest doctor` |
| アンインストール | `gamenest uninstall` |

`gamenest doctor` は AI に渡せるレポートを保存します。名前、グローバル IP、キーはできるだけ取り除きますが、送る前に自分でも中身を確かめてください。

終了と更新をすると、遊んでいる部屋は消えます。

## 言語とポート

表示はシステムの言語に合わせます。ポートは 3000 で、使用中なら次の空いている番号になります。自分で指定することもできます：

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | GAMENEST_LANG=ja GAMENEST_PORT=3100 sh
```

```powershell
$env:GAMENEST_LANG = 'ja'; $env:GAMENEST_PORT = 3100; irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

## ほかの方法

- Android で起動：[GitHub Releases](https://github.com/absswds/GameNest/releases/latest) から APK をダウンロード。
- Docker： `docker run -d --name gamenest -p 3000:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest`
- Node.js 18+： `npx gamenest`

GameNest は家や寮などの LAN で使うものです。インターネットに直接公開しないでください。
