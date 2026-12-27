# GameNest for Windows, in PowerShell 5.1 or 7:
#   irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex
#
# What it does:
#   - Downloads GameNest-Windows.exe of the newest release on GitHub, checks its SHA-256 and starts it.
#   - Installs into %LOCALAPPDATA%\Programs\GameNest, with a `gamenest` command and a Start menu shortcut.
#   - Adds that folder to the PATH of the current user. `gamenest uninstall` takes all of it back.
# What it never does: ask for administrator rights, change settings of other users, send any data.
# Running it again updates GameNest.
#
# Settings: $env:GAMENEST_LANG = zh|zh-Hant|en|ja|ko|es   $env:GAMENEST_PORT = 3000
#
# This file has no byte order mark on purpose: PowerShell 5.1 would hand it to iex as a part of the first word.
# Everything is in one function, so a broken download does nothing. The `gamenest` command is a copy of it.

function Invoke-GameNest {
  param([string]$Command)
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue' # the progress bar of 5.1 makes downloads many times slower
  $global:LASTEXITCODE = 0
  $dir = Join-Path $env:LOCALAPPDATA 'Programs\GameNest'
  $exe = Join-Path $dir 'GameNest-Windows.exe'
  $shortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\GameNest.lnk'
  $repo = 'https://github.com/absswds/GameNest'
  $environment = 'HKCU:\Environment'

  $texts = @{
    'en' = @{
      find = 'Find the newest version: {0}'; download = 'Download GameNest and check it'; start = 'Start GameNest on port {0}'
      command = 'Install the gamenest command and a Start menu shortcut'; path = 'Added to your PATH (only for you): {0}'
      latest = 'GameNest is already up to date'; stopped = 'GameNest is stopped'; notRunning = 'GameNest is not running'; removed = 'GameNest is removed'
      firewall = 'If Windows asks about network access, choose Allow. Otherwise phones cannot connect.'
      badPort = 'GAMENEST_PORT must be a number from 1 to 65535'; busyPort = 'Port {0} is in use. Choose another one, for example $env:GAMENEST_PORT = 3100'
      noDownload = 'The download failed. Check your internet connection and try again.'
      badHash = 'The downloaded file is not the one GitHub published (its SHA-256 is different). It was deleted, nothing was installed. Try again later.'
      noStart = 'GameNest did not start. Restart the computer or run gamenest update.'; notInstalled = 'GameNest is not installed.'
      usage = 'Usage: gamenest [stop | update | doctor | uninstall]'
      hint = 'To find out what is wrong, run'; noDoctor = 'This version has no doctor yet. Update first: gamenest update'
      broken = 'The program file is missing or Windows cannot open it. Antivirus software may have blocked it. Install it again:'
      askUpdate = 'GameNest is running. Updating closes the rooms people are playing in. Update now?'; kept = 'Not updated. Your GameNest was left alone.'
      noTerminal = 'GameNest is running. Updating closes open rooms and nobody can be asked here, so it was left alone. To update, run in a terminal: gamenest update'
      taken = 'Another program is already called gamenest ({0}). It was left alone. To use this one, type its full path: {1}'
      list = 'This will be removed:'; listPath = 'Entry in your PATH'; askRemove = 'Remove all of it? Open rooms are closed.'; notRemoved = 'Nothing was removed.'
      askStar = 'Having fun? Would you like to give the project a star?'; star = 'Having fun? Give the project a star:'
      ready = 'GameNest {0} is running'; open = 'On the same Wi-Fi, open'; run = 'Start'; stop = 'Stop'; update = 'Update'
    }
    'zh' = @{
      find = '找到最新版本：{0}'; download = '下载 GameNest 并核对文件'; start = '启动 GameNest，端口 {0}'
      command = '装好 gamenest 命令和开始菜单快捷方式'; path = '加进了你的 PATH（只影响当前用户）：{0}'
      latest = 'GameNest 已经是最新版'; stopped = 'GameNest 已关闭'; notRunning = 'GameNest 没有在运行'; removed = 'GameNest 已删除'
      firewall = 'Windows 如果问要不要允许访问网络，请点允许，不然手机连不上。'
      badPort = 'GAMENEST_PORT 要写 1 到 65535 之间的数字'; busyPort = '端口 {0} 已经被占用，换一个，例如 $env:GAMENEST_PORT = 3100'
      noDownload = '下载失败。检查网络，再试一次。'
      badHash = '下载到的文件和 GitHub 公布的不一样（SHA-256 对不上），已经删掉，什么都没有装。过一会儿再试。'
      noStart = 'GameNest 没有启动成功。重启电脑，或者运行 gamenest update 再试。'; notInstalled = '没有装 GameNest。'
      usage = '用法：gamenest [stop | update | doctor | uninstall]'
      hint = '想知道哪里出了问题，运行'; noDoctor = '这个版本还没有 doctor，先更新：gamenest update'
      broken = '程序文件不见了，或者 Windows 打不开它，可能是被杀毒软件拦住了。重新装一次：'
      askUpdate = 'GameNest 正在运行。更新会清空正在玩的房间，现在更新吗？'; kept = '没有更新，原来的 GameNest 没有动。'
      noTerminal = 'GameNest 正在运行。更新会清空正在玩的房间，这里没法问你，所以没有动它。要更新就在终端里运行：gamenest update'
      taken = '已经有别的程序叫 gamenest（{0}），没有覆盖它。要用这一个，请输入完整路径：{1}'
      list = '会删掉这些：'; listPath = 'PATH 里的这一项'; askRemove = '全部删掉吗？正在玩的房间也会关掉。'; notRemoved = '什么都没有删。'
      askStar = '觉得好玩的话，要不要给项目点个 star？'; star = '觉得好玩的话，给项目点个 star：'
      ready = 'GameNest {0} 已启动'; open = '手机连同一个 Wi-Fi，打开'; run = '启动'; stop = '关闭'; update = '更新'
    }
    'zh-Hant' = @{
      find = '找到最新版本：{0}'; download = '下載 GameNest 並核對檔案'; start = '啟動 GameNest，連接埠 {0}'
      command = '裝好 gamenest 指令和開始功能表捷徑'; path = '加進了你的 PATH（只影響目前的使用者）：{0}'
      latest = 'GameNest 已經是最新版'; stopped = 'GameNest 已關閉'; notRunning = 'GameNest 沒有在執行'; removed = 'GameNest 已刪除'
      firewall = 'Windows 如果問要不要允許存取網路，請按允許，不然手機連不上。'
      badPort = 'GAMENEST_PORT 要寫 1 到 65535 之間的數字'; busyPort = '連接埠 {0} 已經被占用，換一個，例如 $env:GAMENEST_PORT = 3100'
      noDownload = '下載失敗。檢查網路，再試一次。'
      badHash = '下載到的檔案和 GitHub 公布的不一樣（SHA-256 對不上），已經刪掉，什麼都沒有裝。過一會兒再試。'
      noStart = 'GameNest 沒有啟動成功。重新啟動電腦，或者執行 gamenest update 再試。'; notInstalled = '沒有裝 GameNest。'
      usage = '用法：gamenest [stop | update | doctor | uninstall]'
      hint = '想知道哪裡出了問題，執行'; noDoctor = '這個版本還沒有 doctor，先更新：gamenest update'
      broken = '程式檔案不見了，或者 Windows 打不開它，可能是被防毒軟體擋住了。重新裝一次：'
      askUpdate = 'GameNest 正在執行。更新會清空正在玩的房間，現在更新嗎？'; kept = '沒有更新，原來的 GameNest 沒有動。'
      noTerminal = 'GameNest 正在執行。更新會清空正在玩的房間，這裡沒辦法問你，所以沒有動它。要更新就在終端機裡執行：gamenest update'
      taken = '已經有別的程式叫 gamenest（{0}），沒有覆蓋它。要用這一個，請輸入完整路徑：{1}'
      list = '會刪掉這些：'; listPath = 'PATH 裡的這一項'; askRemove = '全部刪掉嗎？正在玩的房間也會關掉。'; notRemoved = '什麼都沒有刪。'
      askStar = '覺得好玩的話，要不要給專案點個 star？'; star = '覺得好玩的話，給專案點個 star：'
      ready = 'GameNest {0} 已啟動'; open = '手機連同一個 Wi-Fi，打開'; run = '啟動'; stop = '關閉'; update = '更新'
    }
    'ja' = @{
      find = '最新バージョン：{0}'; download = 'GameNest をダウンロードして確認'; start = 'GameNest を起動（ポート {0}）'
      command = 'gamenest コマンドとスタートメニューのショートカットを追加'; path = 'PATH に追加しました（今のユーザーだけ）：{0}'
      latest = 'GameNest はすでに最新版です'; stopped = 'GameNest を終了しました'; notRunning = 'GameNest は起動していません'; removed = 'GameNest を削除しました'
      firewall = 'ネットワークへのアクセスについて Windows に聞かれたら、許可を選んでください。許可しないとスマホからつながりません。'
      badPort = 'GAMENEST_PORT には 1 から 65535 までの数字を指定してください'; busyPort = 'ポート {0} は使用中です。別の番号にしてください。例：$env:GAMENEST_PORT = 3100'
      noDownload = 'ダウンロードできませんでした。ネットワークを確かめて、もう一度試してください。'
      badHash = 'ダウンロードしたファイルが GitHub で公開されているものと違います（SHA-256 が一致しません）。ファイルは削除し、何も入れていません。しばらくしてからもう一度試してください。'
      noStart = 'GameNest を起動できませんでした。パソコンを再起動するか、gamenest update を実行してください。'; notInstalled = 'GameNest は入っていません。'
      usage = '使い方：gamenest [stop | update | doctor | uninstall]'
      hint = '原因を調べるには、次を実行してください'; noDoctor = 'このバージョンにはまだ doctor がありません。先に更新してください：gamenest update'
      broken = 'プログラムのファイルがないか、Windows で開けません。ウイルス対策ソフトに止められた可能性があります。もう一度入れてください：'
      askUpdate = 'GameNest は起動中です。更新すると、遊んでいる部屋は消えます。今更新しますか？'; kept = '更新していません。今の GameNest はそのままです。'
      noTerminal = 'GameNest は起動中です。更新すると遊んでいる部屋が消えますが、ここでは確認できないため、何も変更していません。更新するには端末で実行してください：gamenest update'
      taken = 'gamenest という別のプログラムがすでにあります（{0}）。上書きしていません。こちらを使うには、フルパスを入力してください：{1}'
      list = '次のものを削除します：'; listPath = 'PATH の項目'; askRemove = 'すべて削除しますか？遊んでいる部屋も閉じます。'; notRemoved = '何も削除していません。'
      askStar = '気に入ったら、プロジェクトに star を付けませんか？'; star = '気に入ったら、プロジェクトに star を：'
      ready = 'GameNest {0} が起動しました'; open = 'スマホを同じ Wi-Fi につないで開く'; run = '起動'; stop = '終了'; update = '更新'
    }
    'ko' = @{
      find = '최신 버전: {0}'; download = 'GameNest를 내려받아 확인'; start = 'GameNest 시작, 포트 {0}'
      command = 'gamenest 명령과 시작 메뉴 바로 가기 설치'; path = 'PATH에 추가했어요 (지금 사용자만): {0}'
      latest = 'GameNest가 이미 최신 버전이에요'; stopped = 'GameNest를 종료했어요'; notRunning = 'GameNest가 실행 중이 아니에요'; removed = 'GameNest를 삭제했어요'
      firewall = 'Windows가 네트워크 액세스를 허용할지 물으면 허용을 누르세요. 그래야 휴대폰이 접속할 수 있어요.'
      badPort = 'GAMENEST_PORT에는 1부터 65535까지의 숫자를 쓰세요'; busyPort = '포트 {0}번은 이미 쓰이고 있어요. 다른 번호를 고르세요. 예: $env:GAMENEST_PORT = 3100'
      noDownload = '내려받지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요.'
      badHash = '내려받은 파일이 GitHub에 공개된 파일과 달라요 (SHA-256 불일치). 파일을 삭제했고 아무것도 설치하지 않았어요. 잠시 뒤 다시 해 보세요.'
      noStart = 'GameNest를 시작하지 못했어요. 컴퓨터를 다시 시작하거나 gamenest update를 실행하세요.'; notInstalled = 'GameNest가 설치돼 있지 않아요.'
      usage = '사용법: gamenest [stop | update | doctor | uninstall]'
      hint = '무엇이 문제인지 알아보려면 실행하세요'; noDoctor = '이 버전에는 아직 doctor가 없어요. 먼저 업데이트하세요: gamenest update'
      broken = '프로그램 파일이 없거나 Windows가 열 수 없어요. 백신 프로그램이 막았을 수 있어요. 다시 설치하세요:'
      askUpdate = 'GameNest가 실행 중이에요. 업데이트하면 진행 중인 방이 사라져요. 지금 업데이트할까요?'; kept = '업데이트하지 않았어요. 쓰던 GameNest는 그대로예요.'
      noTerminal = 'GameNest가 실행 중이에요. 업데이트하면 진행 중인 방이 사라지는데 여기서는 물어볼 수 없어서 그대로 두었어요. 업데이트하려면 터미널에서 실행하세요: gamenest update'
      taken = 'gamenest라는 다른 프로그램이 이미 있어요 ({0}). 덮어쓰지 않았어요. 이 프로그램을 쓰려면 전체 경로를 입력하세요: {1}'
      list = '다음을 삭제해요:'; listPath = 'PATH 항목'; askRemove = '모두 삭제할까요? 진행 중인 방도 닫혀요.'; notRemoved = '아무것도 삭제하지 않았어요.'
      askStar = '재미있었다면 프로젝트에 star를 눌러 줄래요?'; star = '재미있었다면 프로젝트에 star를 눌러 주세요:'
      ready = 'GameNest {0} 실행 중'; open = '휴대폰을 같은 Wi-Fi에 연결하고 여기로'; run = '시작'; stop = '종료'; update = '업데이트'
    }
    'es' = @{
      find = 'Última versión: {0}'; download = 'Descargar GameNest y comprobar el archivo'; start = 'Iniciar GameNest en el puerto {0}'
      command = 'Instalar el comando gamenest y un acceso directo en el menú Inicio'; path = 'Añadido a tu PATH (solo para tu usuario): {0}'
      latest = 'GameNest ya está actualizado'; stopped = 'GameNest está cerrado'; notRunning = 'GameNest no está en marcha'; removed = 'GameNest se ha eliminado'
      firewall = 'Si Windows pregunta por el acceso a la red, elige Permitir. Si no, los móviles no podrán conectarse.'
      badPort = 'GAMENEST_PORT debe ser un número del 1 al 65535'; busyPort = 'El puerto {0} está ocupado. Elige otro, por ejemplo $env:GAMENEST_PORT = 3100'
      noDownload = 'La descarga ha fallado. Comprueba la conexión a internet e inténtalo de nuevo.'
      badHash = 'El archivo descargado no es el que publicó GitHub (el SHA-256 no coincide). Se ha borrado y no se ha instalado nada. Inténtalo más tarde.'
      noStart = 'GameNest no se ha iniciado. Reinicia el equipo o ejecuta gamenest update.'; notInstalled = 'GameNest no está instalado.'
      usage = 'Uso: gamenest [stop | update | doctor | uninstall]'
      hint = 'Para saber qué falla, ejecuta'; noDoctor = 'Esta versión todavía no tiene doctor. Actualiza primero: gamenest update'
      broken = 'Falta el archivo del programa o Windows no puede abrirlo. Puede que lo haya bloqueado el antivirus. Instálalo de nuevo:'
      askUpdate = 'GameNest está en marcha. Al actualizar se cierran las partidas en curso. ¿Actualizar ahora?'; kept = 'No se ha actualizado. Tu GameNest sigue como estaba.'
      noTerminal = 'GameNest está en marcha. Al actualizar se cierran las partidas en curso y aquí no se te puede preguntar, así que no se ha tocado. Para actualizar, ejecuta en un terminal: gamenest update'
      taken = 'Ya hay otro programa llamado gamenest ({0}). No se ha tocado. Para usar este, escribe su ruta completa: {1}'
      list = 'Se eliminará esto:'; listPath = 'Entrada de tu PATH'; askRemove = '¿Eliminarlo todo? Las partidas en curso se cierran.'; notRemoved = 'No se ha eliminado nada.'
      askStar = '¿Te gusta? ¿Quieres darle una star al proyecto?'; star = '¿Te gusta? Dale una star al proyecto:'
      ready = 'GameNest {0} está en marcha'; open = 'Conecta el móvil a la misma Wi-Fi y abre'; run = 'Iniciar'; stop = 'Cerrar'; update = 'Actualizar'
    }
  }
  $tag = if ($env:GAMENEST_LANG) { $env:GAMENEST_LANG } else { (Get-UICulture).Name }
  $lang = switch -Regex ($tag) {
    '^zh[-_](hant|tw|hk|mo)' { 'zh-Hant'; break }
    '^(zh|ja|ko|es)\b' { $Matches[1].ToLower(); break }
    default { 'en' }
  }
  $t = $texts[$lang]

  # ---- Output ----

  function Write-Line([string]$Text, [string]$Color) {
    if ($Color -and -not $env:NO_COLOR) { Write-Host $Text -ForegroundColor $Color } else { Write-Host $Text }
  }
  function Write-Doing([string]$Text) {
    if (-not [Console]::IsOutputRedirected) { Write-Host "  … $Text" -NoNewline }
  }
  function Clear-Doing {
    if (-not [Console]::IsOutputRedirected) { Write-Host ("`r" + ' ' * [Math]::Max(0, [Console]::WindowWidth - 1) + "`r") -NoNewline }
  }
  function Write-Done([string]$Text) {
    Clear-Doing
    if ($env:NO_COLOR) { Write-Host '  ✓' -NoNewline } else { Write-Host '  ✓' -ForegroundColor Green -NoNewline }
    Write-Host " $Text"
  }
  # An error the user can read: caught at the end of this file
  function Stop-With([string]$Text, [string]$Detail) {
    $e = New-Object InvalidOperationException $Text
    $e.Data['GameNest'] = "$Detail"
    throw $e
  }
  function Test-Terminal { [Environment]::UserInteractive -and -not [Console]::IsInputRedirected }
  # Only y means yes
  function Read-Yes([string]$Question) {
    if (-not (Test-Terminal)) { return $false }
    Write-Host "`n  $Question [y/N] " -NoNewline
    try { return (Read-Host) -match '^\s*y(es)?\s*$' } catch { Write-Host ''; return $false }
  }

  # ---- GameNest itself ----

  function Get-Server { Get-Process -Name 'GameNest-Windows' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } }
  function Stop-Server {
    foreach ($p in @(Get-Server)) {
      Stop-Process -Id $p.Id -Force
      [void]$p.WaitForExit(10000)
    }
    # Without port.txt doctor knows that GameNest was closed on purpose. The cache is made anew at every start.
    foreach ($name in 'port.txt', 'cache') {
      if (Test-Path -LiteralPath (Join-Path $dir $name)) { Remove-Item -LiteralPath (Join-Path $dir $name) -Recurse -Force }
    }
  }
  function Test-Port([int]$Port) {
    # Bound but never listening, so the firewall does not ask about PowerShell
    $socket = New-Object Net.Sockets.Socket ([Net.Sockets.AddressFamily]::InterNetwork, [Net.Sockets.SocketType]::Stream, [Net.Sockets.ProtocolType]::Tcp)
    try {
      $socket.ExclusiveAddressUse = $true
      $socket.Bind((New-Object Net.IPEndPoint ([Net.IPAddress]::Any, $Port)))
      return $true
    } catch { return $false } finally { $socket.Close() }
  }
  # GAMENEST_PORT is taken as it is or not at all
  function Get-FreePort {
    if ($env:GAMENEST_PORT) {
      if ($env:GAMENEST_PORT -notmatch '^\d{1,5}$' -or [int]$env:GAMENEST_PORT -lt 1 -or [int]$env:GAMENEST_PORT -gt 65535) { Stop-With $t.badPort }
      if (-not (Test-Port $env:GAMENEST_PORT)) { Stop-With ($t.busyPort -f $env:GAMENEST_PORT) }
      return [int]$env:GAMENEST_PORT
    }
    foreach ($port in 3000..3050) { if (Test-Port $port) { return $port } }
    Stop-With ($t.busyPort -f 3000)
  }
  function Get-ServerPort($Process) {
    $found = Get-NetTCPConnection -State Listen -OwningProcess $Process.Id -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { $found.LocalPort } else { 3000 }
  }
  # Runs something with extra environment variables and puts the old ones back: this may be the user's own session
  function Use-Environment([hashtable]$Values, [scriptblock]$Do) {
    $before = @{}
    foreach ($name in $Values.Keys) {
      $before[$name] = [Environment]::GetEnvironmentVariable($name)
      [Environment]::SetEnvironmentVariable($name, "$($Values[$name])")
    }
    try { & $Do } finally { foreach ($name in $before.Keys) { [Environment]::SetEnvironmentVariable($name, $before[$name]) } }
  }
  # Starts it without a window, unless it runs already. Returns its port.
  function Start-Server {
    $running = @(Get-Server)[0]
    if ($running) { return Get-ServerPort $running }
    $port = Get-FreePort
    Write-Doing ($t.start -f $port)
    [IO.File]::WriteAllText((Join-Path $dir 'port.txt'), "$port")
    # Through cmd, which writes the log: Start-Process would hand down open files of this window with it
    # PKG_NATIVE_CACHE_PATH: the exe unpacks a few files, by default into .cache of the user, and leaves them there
    $values = @{ PORT = $port; GAMENEST_LANG = $lang; GAMENEST_COMMAND = [int](Test-OnPath); PKG_NATIVE_CACHE_PATH = (Join-Path $dir 'cache') }
    $server = Use-Environment $values {
      Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c GameNest-Windows.exe > server.log 2>&1' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
    }
    if ($server.WaitForExit(1500)) {
      Stop-With $t.noStart "$(@(Get-Content -LiteralPath (Join-Path $dir 'server.log') -Encoding UTF8 -ErrorAction SilentlyContinue | Select-Object -Last 5) -join "`n    ")"
    }
    Write-Done ($t.start -f $port)
    return $port
  }
  function Test-OnPath { ($env:Path -split ';') -contains $dir }
  # The screen is drawn by GameNest itself, see startup-port.js
  function Show-Screen([int]$Port, [bool]$AsksStar) {
    $version = [IO.File]::ReadAllText((Join-Path $dir 'version.txt')).Trim()
    if ([version]$version -ge [version]'3.1.1') {
      $values = @{ PORT = $Port; GAMENEST_LANG = $lang; GAMENEST_COMMAND = [int](Test-OnPath); GAMENEST_STAR = [int](-not $AsksStar) }
      $screen = Use-Environment $values { Start-Process -FilePath $exe -ArgumentList '--screen' -NoNewWindow -Wait -PassThru }
      if ($screen.ExitCode -ne 0) { Stop-With $t.noStart }
      return
    }
    # Older versions cannot draw it
    $url = $null
    for ($i = 0; -not $url -and $i -lt 40; $i++) {
      try { $url = ([Uri](Invoke-RestMethod "http://localhost:$Port/api/share-url?room=A" -UseBasicParsing -TimeoutSec 3).url).GetLeftPart('Authority') } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $url) { Stop-With $t.noStart }
    Write-Line "`n  $($t.ready -f $version)`n" 'Yellow'
    Write-Host "  $($t.open)  $url`n"
    if (Test-OnPath) { Write-Host "  $($t.run)  gamenest`n  $($t.stop)  gamenest stop`n  $($t.update)  gamenest update" }
  }
  # GameNest checks itself, see startup-port.js. Returns the exit code.
  function Start-Doctor {
    $version = "$(Get-Content -LiteralPath (Join-Path $dir 'version.txt') -ErrorAction SilentlyContinue)"
    if ($version -and [version]$version -lt [version]'3.1.1') { Stop-With $t.noDoctor }
    try {
      return (Use-Environment @{ GAMENEST_LANG = $lang } { Start-Process -FilePath $exe -ArgumentList 'doctor' -NoNewWindow -Wait -PassThru }).ExitCode
    } catch { Stop-With $t.broken 'irm https://raw.githubusercontent.com/absswds/GameNest/master/install.ps1 | iex' }
  }

  # ---- Download ----

  function Get-Sha256([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($sha.ComputeHash($stream)) -replace '-', '').ToLower() } finally { $stream.Close(); $sha.Dispose() }
  }
  # Returns $true when the newest version is in place, $false when it was left alone
  function Update-Program {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    try { $release = Invoke-RestMethod 'https://api.github.com/repos/absswds/GameNest/releases/latest' -UseBasicParsing } catch { Stop-With $t.noDownload $_.Exception.Message }
    $asset = @($release.assets | Where-Object { $_.name -eq 'GameNest-Windows.exe' })[0]
    $version = "$($release.tag_name)" -replace '^v', ''
    if ($version -notmatch '^\d+\.\d+\.\d+$' -or -not $asset -or "$($asset.digest)" -notmatch '^sha256:[0-9a-f]{64}$' -or
      -not "$($asset.browser_download_url)".StartsWith("$repo/releases/download/", [StringComparison]::Ordinal)) {
      Stop-With $t.noDownload 'GameNest-Windows.exe / sha256 ?'
    }
    $wanted = $asset.digest.Substring(7)
    Write-Done ($t.find -f $version)
    if ((Test-Path -LiteralPath $exe) -and (Get-Sha256 $exe) -eq $wanted) {
      [IO.File]::WriteAllText((Join-Path $dir 'version.txt'), $version)
      Write-Done $t.latest
      return $true
    }
    if ((Get-Server) -and -not (Test-Terminal)) { Write-Host "  $($t.noTerminal)"; return $false }

    [void][IO.Directory]::CreateDirectory($dir)
    $new = "$exe.new"
    Write-Doing $t.download
    try {
      try { Invoke-WebRequest $asset.browser_download_url -OutFile $new -UseBasicParsing } catch { Stop-With $t.noDownload $_.Exception.Message }
      if ((Get-Sha256 $new) -ne $wanted) { Stop-With $t.badHash }
      Write-Done $t.download
      if (Get-Server) {
        if (-not (Read-Yes $t.askUpdate)) { Write-Host "  $($t.kept)"; return $false }
        Stop-Server
      }
      Move-Item -LiteralPath $new -Destination $exe -Force
    } finally {
      if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Force }
      if (-not (Get-ChildItem -LiteralPath $dir -Force)) { Remove-Item -LiteralPath $dir }
    }
    [IO.File]::WriteAllText((Join-Path $dir 'version.txt'), $version)
    return $true
  }

  # ---- The gamenest command, PATH and Start menu ----

  # As written in the registry, with %names% left as they are
  function Get-UserPath { "$((Get-Item $environment).GetValue('Path', '', 'DoNotExpandEnvironmentNames'))" }
  function Set-UserPath([string]$Value) {
    $item = Get-Item $environment
    $kind = if ($item.GetValueNames() -contains 'Path') { $item.GetValueKind('Path') } else { 'ExpandString' }
    Set-ItemProperty -Path $environment -Name Path -Value $Value -Type $kind
    # Writes nothing, but tells open programs that the variables have changed
    [Environment]::SetEnvironmentVariable('GAMENEST_PATH_CHANGED', $null, 'User')
  }
  function Install-Command([string]$Source) {
    $script = "# GameNest command, made by install.ps1 ($repo)`r`nfunction Invoke-GameNest {$Source}`r`n" +
      "Invoke-GameNest `$(if (`$args.Count) { `"`$args`" } else { 'start' })`r`nexit `$global:LASTEXITCODE`r`n"
    # Not gamenest.ps1: PowerShell would prefer that to gamenest.cmd, and scripts are blocked on most computers.
    # With the byte order mark: without it 5.1 reads files in the old code page of the system
    [IO.File]::WriteAllText((Join-Path $dir 'command.ps1'), $script, (New-Object Text.UTF8Encoding $true))
    # goto ends the batch file before the rest of the line runs, because uninstall deletes it meanwhile
    [IO.File]::WriteAllText((Join-Path $dir 'gamenest.cmd'),
      "@(goto) 2>nul & powershell -NoProfile -ExecutionPolicy Bypass -File `"%~dp0command.ps1`" %*`r`n", [Text.Encoding]::ASCII)
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
    $link.TargetPath = $env:ComSpec
    $link.Arguments = "/k `"`"$(Join-Path $dir 'gamenest.cmd')`"`""
    $link.WorkingDirectory = $env:USERPROFILE
    $link.IconLocation = "$exe,0"
    [void][IO.Directory]::CreateDirectory((Split-Path $shortcut))
    $link.Save()
    Write-Done $t.command

    $other = @(Get-Command gamenest -All -ErrorAction SilentlyContinue | Where-Object { "$($_.Source)" -notlike "$dir\*" })[0]
    if ($other) {
      Write-Host "  $($t.taken -f $(if ($other.Source) { $other.Source } else { $other.Name }), (Join-Path $dir 'gamenest.cmd'))"
      return
    }
    $path = Get-UserPath
    if (($path -split ';') -notcontains $dir) {
      Set-UserPath ("$($path.TrimEnd(';'));$dir".TrimStart(';'))
      Write-Done ($t.path -f $dir)
    }
    if (-not (Test-OnPath)) { $env:Path = "$($env:Path.TrimEnd(';'));$dir" }
  }
  function Uninstall-GameNest {
    $files = @('GameNest-Windows.exe', 'gamenest.cmd', 'command.ps1', 'version.txt', 'port.txt', 'server.log', 'cache' | ForEach-Object { Join-Path $dir $_ }) +
      $shortcut + (Join-Path $env:USERPROFILE 'gamenest-doctor.txt') |
      Where-Object { Test-Path -LiteralPath $_ }
    $path = Get-UserPath
    $onPath = ($path -split ';') -contains $dir
    if (-not $files -and -not $onPath) { Write-Host "  $($t.notInstalled)"; return }
    Write-Host "`n  $($t.list)"
    $files | ForEach-Object { Write-Host "    $_" }
    if ($onPath) { Write-Host "    $($t.listPath)  $dir" }
    if (-not (Read-Yes $t.askRemove)) { Write-Host "  $($t.notRemoved)"; return }
    Stop-Server
    $files | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Remove-Item -LiteralPath $_ -Force }
    # Only when nothing else is in it
    if ((Test-Path -LiteralPath $dir) -and -not (Get-ChildItem -LiteralPath $dir -Force)) { Remove-Item -LiteralPath $dir -ErrorAction SilentlyContinue }
    if ($onPath) { Set-UserPath ((($path -split ';') | Where-Object { $_ -ne $dir }) -join ';') }
    $env:Path = (($env:Path -split ';') | Where-Object { $_ -ne $dir }) -join ';'
    Write-Done $t.removed
  }

  $source = "$($MyInvocation.MyCommand.ScriptBlock)"
  try {
    $installed = Test-Path -LiteralPath $exe
    switch ($Command) {
      '' {
        Write-Host ''
        if (Update-Program) { Install-Command $source }
        if (-not (Get-Server)) { Write-Host "  $($t.firewall)" }
        Show-Screen (Start-Server) $true
        if (Test-Terminal) {
          if (Read-Yes $t.askStar) { try { Start-Process $repo } catch { Write-Host "  $repo" } }
        } else { Write-Host "`n  $($t.star) $repo" }
      }
      'start' {
        if (-not $installed) { Stop-With $t.notInstalled }
        Show-Screen (Start-Server) $false
      }
      'stop' {
        if (Get-Server) { Stop-Server; Write-Done $t.stopped } else { Write-Host "  $($t.notRunning)" }
      }
      'update' {
        [void](Update-Program)
        Show-Screen (Start-Server) $false
      }
      'doctor' {
        if (-not $installed -and -not (Test-Path -LiteralPath (Join-Path $dir 'command.ps1'))) { Stop-With $t.notInstalled }
        $global:LASTEXITCODE = Start-Doctor
      }
      'uninstall' { Uninstall-GameNest }
      default { Write-Host "  $($t.usage)"; $global:LASTEXITCODE = 2 }
    }
  } catch {
    Clear-Doing
    # No `exit` and no `throw`: with iex they would close the user's window or fill it with red text
    Write-Line "  ✗ $($_.Exception.Message)" 'Red'
    $detail = if ($_.Exception.Data.Contains('GameNest')) { $_.Exception.Data['GameNest'] } else { "$($_.InvocationInfo.PositionMessage)" }
    if ($detail) { Write-Host "    $detail" }
    if ($Command -in '', 'start', 'update' -and (Test-Path -LiteralPath (Join-Path $dir 'gamenest.cmd'))) {
      Write-Host "`n  $($t.hint)  $(if (Test-OnPath) { 'gamenest' } else { Join-Path $dir 'gamenest.cmd' }) doctor"
    }
    $global:LASTEXITCODE = 1
  }
}

Invoke-GameNest ''
