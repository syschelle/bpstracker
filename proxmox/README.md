# Optional Proxmox LXC deployment

BPSTracker can optionally be deployed into an unprivileged Debian 12 LXC on Proxmox VE. This does **not** replace the normal Docker/GHCR deployment path.

## Design

The Proxmox helper creates an unprivileged LXC with `nesting=1,keyctl=1`, installs Docker Engine and Docker Compose from Docker's Debian repository, then starts a temporary HTTPS first-boot wizard on port `8443`. A per-LXC one-time setup code protects the wizard from another LAN client racing the initial configuration.

Read the one-time code on the Proxmox host with `pct exec <CTID> -- cat /opt/bpstracker/proxmox/setup-token` and enter it in the wizard. The token is deleted after successful setup.

The wizard exists only until setup succeeds. It creates `/opt/bpstracker/.env` with mode `0600`, starts BPSTracker, waits for the backend health check, writes `.proxmox-setup-complete`, and disables itself.

### SECRET_KEY modes

The first-boot wizard offers two modes:

1. **Create a new key** – move the mouse or a pointer inside the entropy field. Browser movement/timing data is mixed with 32 bytes from `crypto.getRandomValues()` and SHA-256. Mouse movement is supplemental entropy, never the sole random source. The resulting key is 64 hexadecimal characters.
2. **Use an existing key** – enter the current BPSTracker `SECRET_KEY` twice. Minimum length is 32 characters. Use this mode when migrating an existing installation whose encrypted application secrets must remain decryptable.

The secret is sent only to the temporary first-boot service over HTTPS. A self-signed certificate is generated inside the LXC during setup. Verify that you are connecting to the expected LXC address before accepting the certificate warning.

## Create the LXC

Run on the Proxmox VE host as root after the release/tag exists:

```bash
curl -fsSL https://raw.githubusercontent.com/syschelle/bpstracker/v0.9.78/proxmox/create-lxc.sh -o /root/bpstracker-create-lxc.sh
chmod 700 /root/bpstracker-create-lxc.sh
/root/bpstracker-create-lxc.sh
```

The helper asks for CT ID, hostname, storage, bridge, disk, CPU, memory, swap, and DHCP/static IPv4 configuration. Defaults are 2 cores, 2 GiB RAM, 512 MiB swap, and a 32 GiB root disk.

## Existing BPSTracker backup

For migration:

1. Create/download the encrypted `.bpsenc` backup on the existing BPSTracker system.
2. Create the new Proxmox LXC.
3. In the first-boot wizard select **Use an existing key** and enter the old system's `SECRET_KEY`.
4. Complete the first-boot wizard.
5. Open BPSTracker on port `5173`, create/login as administrator, then use the normal Backup/Restore web interface to upload and restore the `.bpsenc` file.
6. Reconfigure host-specific values such as trusted reverse proxies in `/opt/bpstracker/.env` if needed.

The `.bpsenc` application backup intentionally does not restore the host `.env` or its `SECRET_KEY`.

## Security notes

- The wizard is intentionally temporary and is disabled after successful installation. It also requires a per-LXC one-time setup code stored root-only inside the container.
- `/opt/bpstracker/.env` is root-owned with mode `0600`.
- PostgreSQL receives a separate randomly generated 48-character hexadecimal password during first boot.
- Do not expose port `8443` to the public internet.
- Prefer placing the LXC on a trusted management/LAN network for initial setup.
- Docker inside LXC is nested containerization. Keep Proxmox VE and the LXC updated and review Proxmox guidance for your host/storage combination.
