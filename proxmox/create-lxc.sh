#!/usr/bin/env bash
set -euo pipefail
umask 077

if [ "$(id -u)" -ne 0 ]; then
  echo "ERROR: run this script as root on the Proxmox VE host." >&2
  exit 1
fi
for cmd in pct pveam pvesh curl; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "ERROR: $cmd not found. Run on a Proxmox VE host." >&2; exit 1; }
done

TAG="${BPSTRACKER_SETUP_TAG:-v0.9.79}"
RAW="https://raw.githubusercontent.com/syschelle/bpstracker/${TAG}"
DEFAULT_CTID="$(pvesh get /cluster/nextid)"
read -r -p "Container ID [${DEFAULT_CTID}]: " CTID
CTID="${CTID:-$DEFAULT_CTID}"
read -r -p "Hostname [bpstracker]: " HOSTNAME
HOSTNAME="${HOSTNAME:-bpstracker}"
read -r -p "Storage [local-lvm]: " STORAGE
STORAGE="${STORAGE:-local-lvm}"
read -r -p "Template storage [local]: " TEMPLATE_STORAGE
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-local}"
read -r -p "Bridge [vmbr0]: " BRIDGE
BRIDGE="${BRIDGE:-vmbr0}"
read -r -p "Root disk size in GiB [32]: " DISK
DISK="${DISK:-32}"
read -r -p "CPU cores [2]: " CORES
CORES="${CORES:-2}"
read -r -p "RAM in MiB [2048]: " MEMORY
MEMORY="${MEMORY:-2048}"
read -r -p "Swap in MiB [512]: " SWAP
SWAP="${SWAP:-512}"
read -r -p "Network (dhcp or CIDR, e.g. 192.168.178.211/24) [dhcp]: " IPADDR
IPADDR="${IPADDR:-dhcp}"
read -r -p "Create reusable Proxmox template instead of a running BPSTracker LXC? [y/N]: " AS_TEMPLATE
AS_TEMPLATE="${AS_TEMPLATE:-N}"
if [[ "$AS_TEMPLATE" =~ ^[YyJj]$ ]] && [ "$IPADDR" != "dhcp" ]; then
  echo "Reusable templates use DHCP to avoid cloning a static address. Switching template network to DHCP."
  IPADDR="dhcp"
fi
GATEWAY=""
if [ "$IPADDR" != "dhcp" ]; then
  read -r -p "Gateway: " GATEWAY
  [ -n "$GATEWAY" ] || { echo "ERROR: gateway is required for static IPv4." >&2; exit 1; }
fi

if pct status "$CTID" >/dev/null 2>&1; then
  echo "ERROR: CT $CTID already exists." >&2
  exit 1
fi

pveam update >/dev/null
TEMPLATE="$(pveam available --section system | awk '$2 ~ /^debian-12-standard_/ {print $2}' | tail -n1)"
if [ -z "$TEMPLATE" ]; then
  echo "ERROR: no Debian 12 standard LXC template found in pveam catalog." >&2
  exit 1
fi
if ! pveam list "$TEMPLATE_STORAGE" | awk '{print $1}' | grep -q "/${TEMPLATE}$"; then
  echo "Downloading $TEMPLATE to $TEMPLATE_STORAGE ..."
  pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"
fi
TEMPLATE_VOL="${TEMPLATE_STORAGE}:vztmpl/${TEMPLATE}"
NET="name=eth0,bridge=${BRIDGE},ip=${IPADDR},type=veth"
if [ -n "$GATEWAY" ]; then NET+=",gw=${GATEWAY}"; fi

pct create "$CTID" "$TEMPLATE_VOL" \
  --hostname "$HOSTNAME" \
  --unprivileged 1 \
  --features nesting=1,keyctl=1 \
  --cores "$CORES" \
  --memory "$MEMORY" \
  --swap "$SWAP" \
  --rootfs "${STORAGE}:${DISK}" \
  --net0 "$NET" \
  --onboot 1 \
  --start 1

for _ in $(seq 1 60); do
  if pct exec "$CTID" -- bash -lc 'getent hosts deb.debian.org >/dev/null 2>&1'; then break; fi
  sleep 2
done

pct exec "$CTID" -- bash -lc "export BPSTRACKER_SETUP_TAG='${TAG}'; curl -fsSL '${RAW}/proxmox/install-firstboot.sh' -o /root/bpstracker-install-firstboot.sh; chmod 700 /root/bpstracker-install-firstboot.sh; /root/bpstracker-install-firstboot.sh"

IP="$(pct exec "$CTID" -- hostname -I 2>/dev/null | awk '{print $1}')"
if [[ "$AS_TEMPLATE" =~ ^[YyJj]$ ]]; then
  echo "Preparing CT $CTID as a reusable BPSTracker template ..."
  pct exec "$CTID" -- bash -lc 'systemctl stop bpstracker-firstboot.service || true; rm -f /opt/bpstracker/.proxmox-setup-complete /opt/bpstracker/proxmox/setup-token /opt/bpstracker/proxmox/tls/cert.pem /opt/bpstracker/proxmox/tls/key.pem; apt-get clean; rm -rf /var/lib/apt/lists/*; truncate -s 0 /etc/machine-id; rm -f /var/lib/dbus/machine-id'
  pct shutdown "$CTID" --timeout 60 || pct stop "$CTID"
  pct template "$CTID"
  echo
  echo "BPSTracker Proxmox template created successfully."
  echo "Template CT ID: $CTID"
  echo "Clone this template in Proxmox and start the clone; the first-boot wizard starts automatically."
  echo "The clone will generate its own HTTPS certificate and one-time setup code on first wizard start."
  echo "Read the clone setup code with: pct exec <clone-id> -- cat /opt/bpstracker/proxmox/setup-token"
else
  echo
  echo "BPSTracker LXC created successfully."
  echo "CT ID:    $CTID"
  echo "Hostname: $HOSTNAME"
  for _ in $(seq 1 20); do
    SETUP_CODE="$(pct exec "$CTID" -- cat /opt/bpstracker/proxmox/setup-token 2>/dev/null || true)"
    [ -n "$SETUP_CODE" ] && break
    sleep 1
  done
  echo "Wizard:   https://${IP:-<container-ip>}:8443"
  echo "Setup code: ${SETUP_CODE:-read with pct exec $CTID -- cat /opt/bpstracker/proxmox/setup-token}"
  echo "After the wizard completes: http://${IP:-<container-ip>}:5173"
fi
echo
echo "The Proxmox deployment path is optional; normal BPSTracker deployments are unchanged."
