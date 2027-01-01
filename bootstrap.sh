#!/usr/bin/env bash
# Keep the entire program inside functions so a truncated pipe cannot run a partial install.
set -euo pipefail

fetch_project() {
  local url=https://codeload.github.com/Bneoxy/Hades-Panel/tar.gz/refs/heads/main
  curl -fsSL --retry 3 --connect-timeout 15 --proto '=https' --proto-redir '=https' "$url" -o "$work/project.tar.gz"
  mkdir "$work/source"
  tar -xzf "$work/project.tar.gz" --strip-components=1 --no-same-owner -C "$work/source"
  local file
  for file in install.sh pki.sh runtime.sh settings.mjs check-web upgrade-web.sh panel.mjs subscriptions.mjs subscription-edge.mjs certificates.mjs relay-auth.mjs relay-manager.py instances.mjs index.html vpn.jpg hook firewall hades; do
    [[ -s "$work/source/$file" && ! -L "$work/source/$file" ]] || {
      echo "Incomplete Hades Panel download: $file" >&2
      return 1
    }
  done
  bash -n "$work/source/install.sh"
}

main() {
  local elevate=()
  [[ -f /etc/debian_version && -d /run/systemd/system && -c /dev/net/tun ]] || {
    echo 'Use a fresh Debian or Ubuntu VPS with systemd and TUN enabled.' >&2
    exit 1
  }
  if (( EUID != 0 )); then
    command -v sudo >/dev/null || { echo 'Run as root or install sudo.' >&2; exit 1; }
    elevate=(sudo)
  fi
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  echo 'Downloading Hades Panel from GitHub main...'
  fetch_project
  if [[ -f /opt/hades/panel.mjs ]]; then
    "${elevate[@]}" bash "$work/source/upgrade-web.sh"
  else
    "${elevate[@]}" bash "$work/source/install.sh"
  fi
  "${elevate[@]}" bash "$work/source/cache-clients.sh" || echo 'Client downloads incomplete. Existing files retained.' >&2
}

# Restore interactive input for the VPS address, protocol and port questions.
main </dev/tty
