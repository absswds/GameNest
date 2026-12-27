# GameNest 설치

[English](../../README.md#quick-start) · [简体中文](../../README.zh-CN.md#快速开始) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [Español](es.md)

컴퓨터나 NAS에서 실행하면 같은 Wi-Fi에 있는 휴대폰으로 QR 코드를 찍어 함께 놀 수 있어요.

## 명령 한 줄로 설치

macOS / Linux / NAS:

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | sh
```

Docker가 있으면 Docker를, 없으면 Node.js 18 이상을 써요. 둘 다 없으면 어디서 받는지 알려 줘요.

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

`GameNest-Windows.exe`를 내려받아 파일을 확인한 뒤 내 폴더에 설치해요.

관리자 권한은 필요 없어요. 스크립트 내용을 먼저 보고 싶으면 [`install.sh`](../../install.sh)나 [`install.ps1`](../../install.ps1)을 열어 보세요.

## 설치한 뒤

화면에 QR 코드가 나와요. 휴대폰을 같은 Wi-Fi에 연결하고 찍으면 바로 할 수 있어요. Windows가 네트워크 액세스를 허용할지 물으면 "개인 네트워크"만 선택하고 허용을 누르세요. 그래도 휴대폰이 접속하지 못하면 Windows 네트워크 설정에서 집 Wi-Fi를 "개인 네트워크"로 바꾸세요.

| 하고 싶은 일 | 명령 |
| --- | --- |
| 시작 | `gamenest` |
| 종료 | `gamenest stop` |
| 업데이트 | `gamenest update` |
| 문제가 있을 때 점검 | `gamenest doctor` |
| 삭제 | `gamenest uninstall` |

`gamenest doctor`는 AI에게 보낼 수 있는 보고서를 저장해요. 이름, 공인 IP, 키는 최대한 지우지만, 보내기 전에 직접 한번 읽어 보세요.

종료하거나 업데이트하면 진행 중인 방이 사라져요.

## 언어와 포트

안내 문구는 시스템 언어를 따라요. 포트는 3000이고, 이미 쓰이고 있으면 다음 빈 번호를 써요. 직접 정할 수도 있어요:

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | GAMENEST_LANG=ko GAMENEST_PORT=3100 sh
```

```powershell
$env:GAMENEST_LANG = 'ko'; $env:GAMENEST_PORT = 3100; irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

## 다른 방법

- Android에서 열기: [GitHub Releases](https://github.com/absswds/GameNest/releases/latest)에서 APK를 내려받으세요.
- Docker: `docker run -d --name gamenest -p 3000:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest`
- Node.js 18+: `npx gamenest`

GameNest는 집이나 기숙사 같은 로컬 네트워크용이에요. 인터넷에 바로 공개하지 마세요.
