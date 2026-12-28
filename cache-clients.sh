#!/bin/bash
set -eu
dest=/opt/hades/downloads
install -d -m 755 "$dest"
work=$(mktemp -d "$dest/.cache-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
fetch(){
  curl -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 120 --max-filesize 157286400 "$1" -o "$2"
}
publish(){
  local file=$1
  [[ $(stat -c %s "$work/$file") -gt 1000000 ]] || return 1
  [[ $(od -An -tx1 -N4 "$work/$file" | tr -d ' ') == "$2" ]] || return 1
  chmod 644 "$work/$file" && mv -f "$work/$file" "$dest/$file" || return 1
  sha256sum "$dest/$file"
}
windows(){
  fetch https://build.openvpn.net/downloads/releases/latest/openvpn-latest-stable-amd64.msi "$work/openvpn.msi" &&
  publish openvpn.msi d0cf11e0
}
android(){
  local apk
  fetch https://f-droid.org/en/packages/de.blinkt.openvpn/ "$work/page" || return 1
  apk=$(grep -Eo 'de[.]blinkt[.]openvpn_[0-9]+[.]apk' "$work/page" | head -1)
  [[ -n $apk ]] || return 1
  fetch "https://f-droid.org/repo/$apk" "$work/openvpn.apk" &&
  publish openvpn.apk 504b0304
}
failed=0
windows || { echo 'Windows installer unavailable' >&2; failed=1; }
android || { echo 'Android installer unavailable' >&2; failed=1; }
exit "$failed"
