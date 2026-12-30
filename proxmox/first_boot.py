#!/usr/bin/env python3
from __future__ import annotations

import html
import hmac
import json
import os
import secrets
import shutil
import ssl
import subprocess
import threading
import time
import urllib.request
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path('/opt/bpstracker')
PROXMOX_DIR = BASE_DIR / 'proxmox'
ENV_FILE = BASE_DIR / '.env'
COMPLETE_FILE = BASE_DIR / '.proxmox-setup-complete'
CERT_FILE = PROXMOX_DIR / 'tls' / 'cert.pem'
KEY_FILE = PROXMOX_DIR / 'tls' / 'key.pem'
SETUP_TOKEN_FILE = PROXMOX_DIR / 'setup-token'
REPO_RAW_BASE = 'https://raw.githubusercontent.com/syschelle/bpstracker'
DEFAULT_TAG = os.environ.get('BPSTRACKER_SETUP_TAG', 'v0.9.79')
MAX_BODY = 16 * 1024


def _run(command: list[str], *, cwd: Path | None = None, timeout: int = 1800) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        cwd=str(cwd) if cwd else None,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=timeout,
        check=True,
    )


def _download(url: str, target: Path) -> None:
    request = urllib.request.Request(url, headers={'User-Agent': 'BPSTracker-Proxmox-Setup/0.9.79'})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = response.read()
    if not data:
        raise RuntimeError(f'empty download: {url}')
    target.write_bytes(data)


def _existing_env_value(key: str) -> str:
    if not ENV_FILE.exists():
        return ''
    prefix = key + '='
    for line in ENV_FILE.read_text(encoding='utf-8', errors='replace').splitlines():
        if line.startswith(prefix):
            return line[len(prefix):]
    return ''


def _atomic_write_env(secret_key: str, language: str, tag: str) -> None:
    # Preserve the generated PostgreSQL password across a failed/retried first boot.
    # Replacing it after PostgreSQL initialized would make the persistent database
    # inaccessible on the next attempt.
    pg_password = _existing_env_value('POSTGRES_PASSWORD') or secrets.token_hex(24)
    content = f'''# BPSTracker runtime configuration\n# Created by the optional Proxmox first-boot wizard.\n\nAPP_NAME=BPSTracker\n\nPOSTGRES_DB=bpstracker\nPOSTGRES_USER=bpstracker\nPOSTGRES_PASSWORD={pg_password}\nDATABASE_URL=postgresql+psycopg://bpstracker:{pg_password}@postgres:5432/bpstracker\n\nFRONTEND_PORT=5173\nVITE_API_BASE_URL=same-origin\nBPSTRACKER_IMAGE_TAG={tag}\nBPSTRACKER_LANGUAGE={language}\nBPSTRACKER_DEFAULT_LANGUAGE={language}\n\n# Keep this value secret and backed up. It encrypts application secrets.\nSECRET_KEY={secret_key}\nACCESS_TOKEN_EXPIRE_MINUTES=10080\nAUTH_COOKIE_NAME=bpstracker_access_token\nAUTH_COOKIE_SECURE=false\nAUTH_COOKIE_SAMESITE=lax\nFRONTEND_ORIGIN=*\nBPSTRACKER_TRUSTED_PROXIES=\n\nPOLLING_LOOP_SECONDS=5\nSHELLY_TIMEOUT_SECONDS=5\nSHELLY_MAX_CONCURRENCY=4\n\nBPSTRACKER_INSTALL_PROFILE=regular\nPI_ZERO_2W_MODE=false\nLIVE_DATA_MAX_HOURS=0\nRAW_RETENTION_HOURS=0\n'''
    temp = BASE_DIR / f'.env.proxmox.{os.getpid()}.tmp'
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.chown(temp, 0, 0)
        os.replace(temp, ENV_FILE)
        os.chmod(ENV_FILE, 0o600)
        os.chown(ENV_FILE, 0, 0)
    finally:
        if temp.exists():
            temp.unlink(missing_ok=True)


def _prepare_release_files(tag: str) -> None:
    BASE_DIR.mkdir(parents=True, exist_ok=True)
    files = {
        'docker-compose.images.yml': 0o600,
        'update.sh': 0o750,
        'rotate-secret-key.sh': 0o750,
    }
    for name, mode in files.items():
        tmp = BASE_DIR / f'.{name}.download'
        _download(f'{REPO_RAW_BASE}/{tag}/{name}', tmp)
        os.chmod(tmp, mode)
        os.chown(tmp, 0, 0)
        os.replace(tmp, BASE_DIR / name)
    compose_text = (BASE_DIR / 'docker-compose.images.yml').read_text(encoding='utf-8')
    if '\n  backend:' not in compose_text or '\n  frontend:' not in compose_text:
        raise RuntimeError('downloaded Compose file failed validation')
    _run(['bash', '-n', str(BASE_DIR / 'update.sh')])
    _run(['bash', '-n', str(BASE_DIR / 'rotate-secret-key.sh')])


def _start_bpstracker() -> str:
    (BASE_DIR / 'data' / 'postgres').mkdir(parents=True, exist_ok=True)
    (BASE_DIR / 'data' / 'backend').mkdir(parents=True, exist_ok=True)
    os.chown(BASE_DIR / 'data' / 'backend', 10001, 10001)
    result = _run(
        ['docker', 'compose', '-f', 'docker-compose.images.yml', 'up', '-d', '--pull', 'always', '--remove-orphans'],
        cwd=BASE_DIR,
        timeout=1800,
    )
    return result.stdout[-8000:]


def _healthcheck() -> None:
    deadline = time.monotonic() + 180
    last = ''
    while time.monotonic() < deadline:
        try:
            result = _run(['docker', 'inspect', '-f', '{{.State.Health.Status}}', 'bpstracker-backend'], timeout=15)
            last = result.stdout.strip()
            if last == 'healthy':
                return
        except Exception as exc:  # best-effort wait; surfaced below
            last = str(exc)
        time.sleep(3)
    raise RuntimeError(f'backend did not become healthy (last state: {last})')


def _disable_setup_service_later() -> None:
    def worker() -> None:
        time.sleep(4)
        subprocess.run(['systemctl', 'disable', 'bpstracker-firstboot.service'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(['systemctl', 'stop', 'bpstracker-firstboot.service'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    threading.Thread(target=worker, daemon=True).start()


HTML = r'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BPSTracker – Proxmox First Boot</title>
<style>
:root{font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color-scheme:dark;background:#111827;color:#f3f4f6}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at top,#1f2937 0,#111827 55%);display:flex;align-items:center;justify-content:center;padding:24px}
.card{width:min(900px,100%);background:#111827e8;border:1px solid #374151;border-radius:18px;padding:28px;box-shadow:0 24px 80px #0007}h1{margin:0 0 6px;font-size:1.8rem}p{line-height:1.5;color:#cbd5e1}.tabs{display:flex;gap:10px;margin:24px 0 18px}.tabs button,.primary{border:0;border-radius:10px;padding:11px 16px;font-weight:700;cursor:pointer}.tabs button{background:#1f2937;color:#d1d5db;border:1px solid #4b5563}.tabs button.active{background:#374151;color:white}.panel{display:none}.panel.active{display:block}.entropy{height:260px;border:2px dashed #64748b;border-radius:14px;display:flex;align-items:center;justify-content:center;text-align:center;user-select:none;touch-action:none;background:#0f172a;position:relative;overflow:hidden}.entropy.ready{border-style:solid;border-color:#94a3b8}.dot{position:absolute;width:8px;height:8px;border-radius:50%;background:#e5e7eb;pointer-events:none;opacity:.7}.progress{height:12px;background:#1f2937;border-radius:999px;overflow:hidden;margin:14px 0}.bar{height:100%;width:0;background:#e5e7eb;transition:width .08s linear}.row{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field{margin:14px 0}.field label{display:block;font-weight:650;margin-bottom:6px}.field input,.field select{width:100%;padding:11px 12px;border:1px solid #4b5563;border-radius:9px;background:#0f172a;color:#f9fafb}.muted{font-size:.92rem;color:#94a3b8}.warning{padding:12px 14px;border-radius:10px;background:#2a2112;border:1px solid #7c5b16;color:#fde68a}.primary{width:100%;background:#f3f4f6;color:#111827;margin-top:16px}.primary:disabled{opacity:.45;cursor:not-allowed}.status{white-space:pre-wrap;margin-top:16px;padding:12px;background:#0b1220;border-radius:10px;display:none}.ok{color:#bbf7d0}.err{color:#fecaca}@media(max-width:650px){.row{grid-template-columns:1fr}.card{padding:20px}.entropy{height:220px}}
</style>
</head>
<body><main class="card">
<h1>BPSTracker – Proxmox First Boot</h1>
<p>Dieser Assistent läuft nur bei der Ersteinrichtung des optionalen Proxmox-LXC. Danach wird der Dienst deaktiviert.</p>
<div class="warning"><strong>Migration:</strong> Wenn du später ein bestehendes BPSTracker-Backup über das normale Webinterface einspielen willst, verwende hier den <strong>SECRET_KEY des bisherigen Systems</strong>. Ein neu erzeugter Key kann vorhandene verschlüsselte Secrets nicht entschlüsseln.</div>
<div class="tabs"><button id="tabEntropy" class="active">Neuen Key erzeugen</button><button id="tabManual">Vorhandenen Key verwenden</button></div>
<section id="entropyPanel" class="panel active">
  <p>Bewege Maus oder Finger möglichst zufällig im Feld. Die Bewegungen werden nur lokal im Browser gesammelt. Zusätzlich wird immer <code>crypto.getRandomValues()</code> als kryptographische Zufallsquelle verwendet.</p>
  <div id="entropy" class="entropy"><div><strong id="entropyText">Zufallsdaten sammeln: 0 %</strong><br><span class="muted">Maus bewegen oder mit dem Finger über das Feld fahren</span></div></div>
  <div class="progress"><div id="bar" class="bar"></div></div>
  <p id="generatedInfo" class="muted">Der Key wird erst nach ausreichender Bewegung erzeugt.</p>
  <div id="generatedBox" style="display:none">
    <div class="field"><label for="generatedKey">SECRET_KEY – jetzt sicher speichern</label><input id="generatedKey" readonly spellcheck="false"></div>
    <button id="copyKey" type="button">In Zwischenablage kopieren</button>
    <label style="display:block;margin-top:12px"><input id="savedKey" type="checkbox"> Ich habe den SECRET_KEY sicher gespeichert.</label>
  </div>
</section>
<section id="manualPanel" class="panel">
  <div class="field"><label for="manualKey">SECRET_KEY (mindestens 32 Zeichen)</label><input id="manualKey" type="password" autocomplete="off" spellcheck="false"></div>
  <div class="field"><label for="manualKey2">SECRET_KEY wiederholen</label><input id="manualKey2" type="password" autocomplete="off" spellcheck="false"></div>
</section>
<div class="field"><label for="setupToken">Einmaliger Setup-Code aus der Proxmox-Konsole</label><input id="setupToken" type="password" autocomplete="off" spellcheck="false"><div class="muted">Auf dem Proxmox-Host: <code>pct exec &lt;CTID&gt; -- cat /opt/bpstracker/proxmox/setup-token</code></div></div>
<div class="row">
  <div class="field"><label for="language">Sprache</label><select id="language"><option value="de">Deutsch</option><option value="en">English</option></select></div>
  <div class="field"><label for="tag">Version</label><input id="tag" value="__DEFAULT_TAG__" pattern="(?:v[0-9]+\.[0-9]+\.[0-9]+|latest)"></div>
</div>
<button id="install" class="primary" disabled>BPSTracker installieren</button>
<div id="status" class="status"></div>
<p class="muted">Nach erfolgreicher Installation öffnest du BPSTracker auf Port 5173 und legst dort den ersten Admin-Benutzer an. Das verschlüsselte <code>.bpsenc</code>-Backup kannst du anschließend im normalen Backup/Restore-Bereich hochladen.</p>
</main>
<script>
const targetEvents=256; let events=[]; let generatedKey=''; let mode='entropy'; let busy=false;
const entropy=document.getElementById('entropy'),bar=document.getElementById('bar'),entropyText=document.getElementById('entropyText'),install=document.getElementById('install'),statusBox=document.getElementById('status');
function bytesToHex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
async function makeKey(){
  const random=new Uint8Array(32); crypto.getRandomValues(random);
  const encoded=new TextEncoder().encode(events.join('|'));
  const mixed=new Uint8Array(random.length+encoded.length); mixed.set(random); mixed.set(encoded,random.length);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',mixed));
  generatedKey=bytesToHex(digest); events=[];
  entropy.classList.add('ready'); entropyText.textContent='Zufallsdaten vollständig';
  document.getElementById('generatedInfo').textContent='Ein neuer 64-stelliger SECRET_KEY wurde lokal im Browser erzeugt. Speichere ihn jetzt sicher; nach Abschluss zeigt der Wizard ihn nicht erneut an.';
  document.getElementById('generatedKey').value=generatedKey; document.getElementById('generatedBox').style.display='block';
  updateButton();
}
function collect(ev){
  if(mode!=='entropy'||generatedKey||busy)return;
  const r=entropy.getBoundingClientRect();
  const x=Math.round((ev.clientX-r.left)*1000), y=Math.round((ev.clientY-r.top)*1000);
  events.push(`${performance.now().toFixed(3)}:${x}:${y}:${ev.pointerId||0}:${ev.pressure||0}`);
  const dot=document.createElement('i'); dot.className='dot'; dot.style.left=`${ev.clientX-r.left-4}px`; dot.style.top=`${ev.clientY-r.top-4}px`; entropy.appendChild(dot); setTimeout(()=>dot.remove(),650);
  const pct=Math.min(100,Math.floor(events.length/targetEvents*100)); bar.style.width=pct+'%'; entropyText.textContent=`Zufallsdaten sammeln: ${pct} %`;
  if(events.length>=targetEvents) makeKey();
}
entropy.addEventListener('pointermove',collect);
function selectMode(next){mode=next; generatedKey=next==='entropy'?generatedKey:''; document.getElementById('tabEntropy').classList.toggle('active',next==='entropy');document.getElementById('tabManual').classList.toggle('active',next==='manual');document.getElementById('entropyPanel').classList.toggle('active',next==='entropy');document.getElementById('manualPanel').classList.toggle('active',next==='manual');updateButton()}
document.getElementById('tabEntropy').onclick=()=>selectMode('entropy');document.getElementById('tabManual').onclick=()=>selectMode('manual');
for(const id of ['manualKey','manualKey2','tag','setupToken']) document.getElementById(id).addEventListener('input',updateButton);
document.getElementById('savedKey').addEventListener('change',updateButton);
document.getElementById('copyKey').onclick=async()=>{if(generatedKey){await navigator.clipboard.writeText(generatedKey);document.getElementById('copyKey').textContent='Kopiert'}};
function currentKey(){if(mode==='entropy')return generatedKey;const a=document.getElementById('manualKey').value,b=document.getElementById('manualKey2').value;return a.length>=32&&a===b?a:''}
function updateButton(){const tag=document.getElementById('tag').value.trim();const saved=(mode!=='entropy')||document.getElementById('savedKey').checked;const token=document.getElementById('setupToken').value.trim();install.disabled=busy||!currentKey()||!saved||token.length<16||!/^(?:v\d+\.\d+\.\d+|latest)$/.test(tag)}
install.onclick=async()=>{
  const key=currentKey(); if(!key)return; busy=true;updateButton();statusBox.style.display='block';statusBox.className='status';statusBox.textContent='Installation läuft … Docker-Images werden geladen. Bitte diese Seite geöffnet lassen.';
  try{
    const response=await fetch('/configure',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret_key:key,setup_token:document.getElementById('setupToken').value.trim(),language:document.getElementById('language').value,tag:document.getElementById('tag').value.trim()})});
    const data=await response.json(); if(!response.ok)throw new Error(data.error||'Installation fehlgeschlagen');
    statusBox.classList.add('ok'); statusBox.textContent='Installation erfolgreich. Der Setup-Dienst wird jetzt deaktiviert.\n\nBPSTracker: '+location.protocol+'//'+location.hostname+':5173';
    install.disabled=true;
  }catch(err){statusBox.classList.add('err');statusBox.textContent='Fehler: '+err.message;busy=false;updateButton()}
};
</script></body></html>'''.replace('__DEFAULT_TAG__', html.escape(DEFAULT_TAG))


class Handler(BaseHTTPRequestHandler):
    server_version = 'BPSTrackerFirstBoot/0.9.79'

    def _security_headers(self) -> None:
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")

    def _json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._security_headers()
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path not in ('/', '/index.html'):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if COMPLETE_FILE.exists():
            body = b'BPSTracker setup is already complete. Open the application on port 5173.\n'
            self.send_response(HTTPStatus.GONE)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self._security_headers()
            self.end_headers()
            self.wfile.write(body)
            return
        body = HTML.encode('utf-8')
        self.send_response(HTTPStatus.OK)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._security_headers()
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802
        if self.path != '/configure':
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if COMPLETE_FILE.exists():
            self._json(HTTPStatus.CONFLICT, {'error': 'Setup is already complete'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            self._json(HTTPStatus.BAD_REQUEST, {'error': 'Invalid request length'})
            return
        if length <= 0 or length > MAX_BODY:
            self._json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {'error': 'Invalid request size'})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode('utf-8'))
            secret_key = str(payload.get('secret_key', ''))
            setup_token = str(payload.get('setup_token', '')).strip()
            expected_token = SETUP_TOKEN_FILE.read_text(encoding='utf-8').strip() if SETUP_TOKEN_FILE.exists() else ''
            if not expected_token or not hmac.compare_digest(setup_token, expected_token):
                raise ValueError('Invalid one-time setup code')
            language = str(payload.get('language', 'de')).lower()
            tag = str(payload.get('tag', DEFAULT_TAG)).strip()
            if len(secret_key) < 32:
                raise ValueError('SECRET_KEY must contain at least 32 characters')
            if '\n' in secret_key or '\r' in secret_key or '\x00' in secret_key:
                raise ValueError('SECRET_KEY contains unsupported characters')
            if language not in {'de', 'en'}:
                raise ValueError('Language must be de or en')
            if tag != 'latest':
                parts = tag[1:].split('.') if tag.startswith('v') else []
                if len(parts) != 3 or not all(part.isdigit() for part in parts):
                    raise ValueError('Version must be vX.Y.Z or latest')

            _prepare_release_files('main' if tag == 'latest' else tag)
            _atomic_write_env(secret_key, language, tag)
            output = _start_bpstracker()
            _healthcheck()
            COMPLETE_FILE.write_text(f'completed_at={time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}\ntag={tag}\n', encoding='utf-8')
            os.chmod(COMPLETE_FILE, 0o600)
            os.chown(COMPLETE_FILE, 0, 0)
            SETUP_TOKEN_FILE.unlink(missing_ok=True)
            _disable_setup_service_later()
            self._json(HTTPStatus.OK, {'ok': True, 'message': 'BPSTracker installation completed', 'output': output[-2000:]})
        except subprocess.CalledProcessError as exc:
            self._json(HTTPStatus.INTERNAL_SERVER_ERROR, {'error': f'Command failed: {exc.stdout[-2000:]}'})
        except Exception as exc:
            self._json(HTTPStatus.BAD_REQUEST, {'error': str(exc)})

    def log_message(self, fmt: str, *args) -> None:
        # Never log request bodies or secrets.
        print(f'{self.address_string()} - {fmt % args}', flush=True)


def _ensure_tls_certificate() -> None:
    if CERT_FILE.exists() and KEY_FILE.exists():
        return
    (PROXMOX_DIR / 'tls').mkdir(parents=True, exist_ok=True)
    hostname = os.uname().nodename or 'bpstracker'
    _run([
        'openssl', 'req', '-x509', '-newkey', 'rsa:3072', '-sha256', '-nodes', '-days', '825',
        '-subj', f'/CN={hostname}', '-keyout', str(KEY_FILE), '-out', str(CERT_FILE),
    ], timeout=30)
    os.chmod(KEY_FILE, 0o600)
    os.chmod(CERT_FILE, 0o600)
    os.chown(KEY_FILE, 0, 0)
    os.chown(CERT_FILE, 0, 0)


def _ensure_setup_token() -> None:
    if SETUP_TOKEN_FILE.exists():
        return
    PROXMOX_DIR.mkdir(parents=True, exist_ok=True)
    SETUP_TOKEN_FILE.write_text(secrets.token_hex(8) + '\n', encoding='utf-8')
    os.chmod(SETUP_TOKEN_FILE, 0o600)
    os.chown(SETUP_TOKEN_FILE, 0, 0)


def main() -> None:
    if os.geteuid() != 0:
        raise SystemExit('This setup service must run as root')
    if COMPLETE_FILE.exists():
        raise SystemExit('BPSTracker Proxmox setup is already complete')
    _ensure_tls_certificate()
    _ensure_setup_token()
    server = ThreadingHTTPServer(('0.0.0.0', 8443), Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(str(CERT_FILE), str(KEY_FILE))
    server.socket = context.wrap_socket(server.socket, server_side=True)
    print('BPSTracker Proxmox first-boot wizard listening on https://0.0.0.0:8443', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
