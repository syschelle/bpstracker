#!/usr/bin/env bash
set -euo pipefail
umask 077

if [ "$(id -u)" -ne 0 ]; then
  echo "ERROR: run as root inside the BPSTracker LXC." >&2
  exit 1
fi

TAG="${BPSTRACKER_SETUP_TAG:-v0.9.79}"
BASE=/opt/bpstracker
PROXMOX_DIR="$BASE/proxmox"
RAW="https://raw.githubusercontent.com/syschelle/bpstracker/${TAG}"

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl gnupg openssl python3
install -d -m 0755 /etc/apt/keyrings
if [ ! -f /etc/apt/keyrings/docker.asc ]; then
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
fi
. /etc/os-release
cat >/etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: ${VERSION_CODENAME}
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin fuse-overlayfs
systemctl enable --now docker

install -d -m 0700 "$BASE" "$PROXMOX_DIR" "$PROXMOX_DIR/tls"
curl -fsSL "$RAW/proxmox/first_boot.py" -o "$PROXMOX_DIR/first_boot.py"
chmod 0700 "$PROXMOX_DIR/first_boot.py"
chown root:root "$PROXMOX_DIR/first_boot.py"

HOSTNAME_FQDN="$(hostname -f 2>/dev/null || hostname)"
openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 825 \
  -subj "/CN=${HOSTNAME_FQDN}" \
  -keyout "$PROXMOX_DIR/tls/key.pem" \
  -out "$PROXMOX_DIR/tls/cert.pem" >/dev/null 2>&1
chmod 0600 "$PROXMOX_DIR/tls/key.pem" "$PROXMOX_DIR/tls/cert.pem"
chown root:root "$PROXMOX_DIR/tls/key.pem" "$PROXMOX_DIR/tls/cert.pem"

cat >/etc/systemd/system/bpstracker-firstboot.service <<EOF
[Unit]
Description=BPSTracker optional Proxmox first-boot setup wizard
After=network-online.target docker.service
Wants=network-online.target docker.service
ConditionPathExists=!$BASE/.proxmox-setup-complete

[Service]
Type=simple
User=root
Group=root
Environment=BPSTRACKER_SETUP_TAG=$TAG
ExecStart=/usr/bin/python3 $PROXMOX_DIR/first_boot.py
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=$BASE /etc/systemd/system

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now bpstracker-firstboot.service

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "BPSTracker Proxmox first-boot wizard is ready."
echo "Open: https://${IP:-<container-ip>}:8443"
echo "The certificate is self-signed; verify the address before accepting the browser warning."
echo "After successful setup the wizard disables itself and BPSTracker listens on port 5173."
