#!/bin/sh
# install.sh for real, on a machine that is thrown away afterwards (.github/workflows/install-test.yml):
#   sh tests/install-real.sh docker    needs Docker and expect
#   sh tests/install-real.sh npx       needs Node.js 18 or newer and expect
# The image and the npm package come from this checkout, because nothing of it is published yet. Everything else is real:
# the installer reads itself from a pipe and asks its questions in a terminal, which is closed when it is done.
set -eu

mode=$1
cd "$(dirname "$0")/.."
work=$(mktemp -d)
image=ghcr.io/absswds/gamenest:latest
page=http://127.0.0.1:3000
mkdir "$work/bin" "$work/home"

step() { printf '\n=== %s\n' "$*"; }
stop_here() { printf '\nFAILED: %s\n' "$*" >&2; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$page/" || :; }
goes_up() {
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30; do
    [ "$(status)" != 200 ] || return 0
    sleep 1
  done
  stop_here "the home page does not open"
}
is_down() { [ "$(status)" = 000 ] || stop_here "something still answers on port 3000"; }
# in_terminal ANSWER COMMAND: in a terminal of its own, with ANSWER to every question. The terminal closes at the end.
in_terminal() {
  # shellcheck disable=SC2016 # Tcl
  ANSWER=$1 COMMAND=$2 expect -c '
    set timeout 300
    spawn -noecho sh -c $env(COMMAND)
    expect {
      -re {\[y/N\] $} { send "$env(ANSWER)\r"; exp_continue }
      timeout { puts "\nno end after 5 minutes"; exit 99 }
      eof
    }
    exit [lindex [wait] 3]
  '
}
at_exit() {
  code=$?
  [ "$code" != 0 ] || { rm -rf "$work"; return 0; }
  step "What is there after the failure"
  cat "$HOME/gamenest-doctor.txt" "$HOME/.local/share/gamenest/server.log" 2>/dev/null || :
  [ "$mode" != docker ] || { docker ps -a; docker logs --tail 30 gamenest; } || :
}

[ "$(status)" = 000 ] || stop_here "port 3000 must be free"

if [ "$mode" = docker ]; then
  step "Build the image under its official name"
  docker build -q -t "$image" .
  # Only `docker pull` does nothing: the image is not on the registry yet
  printf '#!/bin/sh\n[ "$1" != pull ] || exit 0\nexec "%s" "$@"\n' "$(command -v docker)" >"$work/bin/docker"
else
  step "Pack the npm package"
  npm pack --silent --pack-destination "$work"
  package=$(echo "$work"/gamenest-*.tgz)
  version=$(node -p 'require("./package.json").version')
  # gamenest@latest is this package
  printf '#!/bin/sh\nfor a in "$@"; do\n  shift\n  [ "$a" != gamenest@latest ] || a="%s"\n  set -- "$@" "$a"\ndone\nexec "%s" "$@"\n' "$package" "$(command -v npx)" >"$work/bin/npx"
  printf '#!/bin/sh\n[ "$1 $2" != "view gamenest@latest" ] || { echo "%s"; exit 0; }\nexec "%s" "$@"\n' "$version" "$(command -v npm)" >"$work/bin/npm"
  # A PATH without docker: links to everything else in the folders that have it
  clean=
  count=0
  old_ifs=$IFS
  IFS=:
  for dir in $PATH; do
    if [ -e "$dir/docker" ]; then
      count=$((count + 1))
      mkdir "$work/links$count"
      ln -s "$dir"/* "$work/links$count/"
      rm "$work/links$count/docker"
      dir=$work/links$count
    fi
    clean=$clean:$dir
  done
  IFS=$old_ifs
  PATH=${clean#:}
  ! command -v docker || stop_here "docker is still in PATH"
fi
chmod 755 "$work/bin/"*
PATH=$work/bin:$PATH
HOME=$work/home
# SSH_CONNECTION: doctor leaves the clipboard alone
export PATH HOME GAMENEST_LANG=en SSH_CONNECTION=test
unset XDG_DATA_HOME
trap at_exit EXIT
gamenest=$HOME/.local/bin/gamenest

step "Install"
in_terminal n 'cat install.sh | sh'
[ "$(cat "$HOME/.local/share/gamenest/mode")" = "$mode" ] || stop_here "installed in another way"
# The terminal of the installer is gone now
sleep 5
[ "$(status)" = 200 ] || stop_here "the server went away together with the installer"

step "Address for the phones"
share=$(curl -s "$page/api/share-url?room=AB12")
echo "$share"
case $share in
  *://localhost* | *://127.* | *://172.17.* | *null*) stop_here "phones cannot open this" ;;
  *'"http://'*':3000/?room=AB12"'*) ;;
  *) stop_here "not an address" ;;
esac

step "Doctor"
in_terminal n "'$gamenest' doctor"

step "Stop"
in_terminal n "'$gamenest' stop"
is_down

step "Start again"
in_terminal n "'$gamenest'"
sleep 5
goes_up

step "Update"
if [ "$mode" = docker ]; then
  before=$(docker inspect -f '{{.Image}}' gamenest)
  docker build -q --label test=2 -t "$image" .
fi
in_terminal y "'$gamenest' update"
goes_up
if [ "$mode" = docker ]; then
  [ "$before" != "$(docker inspect -f '{{.Image}}' gamenest)" ] || stop_here "still the old image"
  ! docker inspect gamenest-old >/dev/null 2>&1 || stop_here "the old container is still there"
fi

step "Uninstall"
in_terminal y "'$gamenest' uninstall"
is_down
left=$(find "$HOME" -iname '*gamenest*')
[ -z "$left" ] || stop_here "left behind: $left"
if [ "$mode" = docker ]; then
  ! docker inspect gamenest >/dev/null 2>&1 || stop_here "the container is still there"
  ! docker image inspect "$image" >/dev/null 2>&1 || stop_here "the image is still there"
elif [ -d "$HOME/.npm/_npx" ]; then
  [ -z "$(ls "$HOME/.npm/_npx")" ] || stop_here "the package is still in the cache of npx"
fi

step "All good"
