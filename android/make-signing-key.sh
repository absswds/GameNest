#!/usr/bin/env bash
# Makes the key that signs the Android app and stores it in the GitHub secrets of the repositories given.
# Run it ONCE, then back up gamenest.p12 and its password: an app signed with another key cannot update the installed one.
#   bash android/make-signing-key.sh <folder for the key> <owner/repo> [owner/repo ...]
# Needs openssl and a signed-in gh. Asks for a password (6+ characters, nothing is shown while typing).
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,5p' "$0"; exit 1; }
dir=$1; shift
out="$dir/gamenest.p12"
[ -e "$out" ] && { echo "$out exists already, nothing changed"; exit 1; }
read -r -s -p "Password: " pass; echo
read -r -s -p "Again:    " again; echo
[ "$pass" = "$again" ] && [ ${#pass} -ge 6 ] || { echo "Passwords differ or are shorter than 6 characters"; exit 1; }
umask 077
mkdir -p "$dir"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 14600 -subj "/CN=GameNest" -keyout "$tmp/key.pem" -out "$tmp/cert.pem" 2>/dev/null
P="$pass" openssl pkcs12 -export -name gamenest -inkey "$tmp/key.pem" -in "$tmp/cert.pem" -out "$out" -passout env:P
for repo in "$@"; do
  base64 < "$out" | tr -d '\n' | gh secret set GN_KEYSTORE_BASE64 -R "$repo"
  printf %s "$pass" | gh secret set GN_KEYSTORE_PASSWORD -R "$repo"
done
echo "Done: $out (back it up together with the password)"
