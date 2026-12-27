# Instalar GameNest

[English](../../README.md#quick-start) · [简体中文](../../README.zh-CN.md#快速开始) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [Español](es.md)

Un ordenador o un NAS hace de anfitrión y los móviles de la misma Wi-Fi escanean un código QR para jugar juntos.

## Instalar con un comando

macOS / Linux / NAS:

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | sh
```

Usa Docker si lo tienes; si no, Node.js 18 o posterior. Si no hay ninguno de los dos, te dice dónde conseguirlos.

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

Descarga `GameNest-Windows.exe`, comprueba el archivo y lo instala en tu propia carpeta.

No hacen falta permisos de administrador. Si quieres leer antes el script, abre [`install.sh`](../../install.sh) o [`install.ps1`](../../install.ps1).

## Después de instalar

En la pantalla aparece un código QR: conecta el móvil a la misma Wi-Fi, escanéalo y a jugar. Si Windows pregunta por el acceso a la red, marca solo «Redes privadas» y elige Permitir. Si los móviles siguen sin conectarse, pon la Wi-Fi de casa como «Red privada» en los ajustes de red de Windows.

| Para | Comando |
| --- | --- |
| Iniciar | `gamenest` |
| Cerrar | `gamenest stop` |
| Actualizar | `gamenest update` |
| Averiguar qué falla | `gamenest doctor` |
| Desinstalar | `gamenest uninstall` |

`gamenest doctor` guarda un informe para enviárselo a una IA. Quita los nombres, las IP públicas y las claves lo mejor que puede; aun así, léelo antes de enviarlo.

Al cerrar o actualizar se pierden las partidas en curso.

## Idioma y puerto

Los mensajes siguen el idioma del sistema. El puerto es el 3000 o, si está ocupado, el siguiente libre. También puedes elegirlos tú:

```bash
curl -fsSL https://raw.githubusercontent.com/absswds/GameNest/master/install.sh | GAMENEST_LANG=es GAMENEST_PORT=3100 sh
```

```powershell
$env:GAMENEST_LANG = 'es'; $env:GAMENEST_PORT = 3100; irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
```

## Otras formas

- Anfitrión en Android: descarga el APK de [GitHub Releases](https://github.com/absswds/GameNest/releases/latest).
- Docker: `docker run -d --name gamenest -p 3000:3000 --restart unless-stopped ghcr.io/absswds/gamenest:latest`
- Node.js 18+: `npx gamenest`

GameNest está pensado para redes locales, en casa o en una residencia. No lo abras directamente a internet.
