#!/usr/bin/env python3
"""Root-only BackPack subscription relay. Never print tunnel tokens."""
import argparse
import fcntl
import hashlib
import hmac
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import ssl
import subprocess
import sys
import tempfile
import time
import tomllib

BACKPACK = Path('/etc/backpack')
BASE = Path('/etc/hades-relay')
STATE = Path('/var/lib/hades-relay')
NGINX = BASE / 'nginx.conf'
ROUTES = BASE / 'routes.conf'
LOCAL_PORT = 18787
NAME = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,62}\Z')
HOST = re.compile(r'(?=.{1,253}\Z)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z')


def run(*args, capture=False, timeout=15):
    return subprocess.run(args, check=True, stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, text=True, timeout=timeout).stdout


def active(name):
    return subprocess.run(['systemctl', 'is-active', '--quiet', f'backpack-{name}.service'],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5).returncode == 0


def key(token):
    if not isinstance(token, str) or len(token) < 32:
        raise ValueError('BackPack token too short')
    return hmac.digest(token.encode(), b'hades-subscription-relay/v1', 'sha256')


def address_port(address):
    return int(address.rsplit(':', 1)[1])


def configs(role):
    for path in sorted(BACKPACK.glob('*.toml')):
        if not NAME.fullmatch(path.stem) or path.is_symlink():
            continue
        try:
            data = tomllib.loads(path.read_text()).get(role)
            if isinstance(data, dict):
                yield path, data
        except (ValueError, OSError):
            continue


def clients():
    result = []
    for path, c in configs('client'):
        try:
            port = address_port(c['remote_addr'])
            if 1 <= port <= 65535:
                result.append({'control': port, 'key': key(c['token']).hex(), 'active': active(path.stem)})
        except (KeyError, ValueError, OSError, subprocess.SubprocessError):
            continue
    return result


def payload(p):
    return '\n'.join(str(v) for v in ('hades-relay-v1', p['action'], p['control'], p['host'],
                                      p['port'], p['fingerprint'], p['nonce'], p['time'])).encode()


def exchange(local, control, host, port, secret, action, expected=None):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    # Bootstrap trust with a proof bound to this TLS leaf and the BackPack token.
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    conn = http.client.HTTPSConnection('127.0.0.1', local, timeout=7, context=context)
    try:
        conn.connect()
        peer = conn.sock.getpeercert(binary_form=True)
        fingerprint = hashlib.sha256(peer).hexdigest()
        if expected and fingerprint != expected:
            raise ValueError('Unexpected relay TLS identity')
        p = dict(action=action, control=control, host=host, port=port, fingerprint=fingerprint,
                 nonce=secrets.token_hex(32), time=int(time.time()))
        p['mac'] = hmac.digest(secret, payload(p), 'sha256').hex()
        conn.request('POST', '/relay-control', json.dumps(p), {'Content-Type': 'application/json'})
        r = conn.getresponse()
        response = json.loads(r.read(8193))
        proof = hmac.digest(secret, b'response\n' + payload(p), 'sha256').hex()
        if r.status != 200 or not response.get('ok') or not hmac.compare_digest(str(response.get('mac', '')), proof):
            raise ValueError('Unauthenticated relay backend')
        return fingerprint, ssl.DER_cert_to_PEM_cert(peer)
    finally:
        conn.close()


def atomic(path, content, mode=0o600):
    if isinstance(content, str):
        content = content.encode()
    fd, temp = tempfile.mkstemp(prefix='.' + path.name + '-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as f:
            os.fchmod(f.fileno(), mode)
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def port_numbers(c):
    # Reserve any exposed range, including those in stopped tunnel configs.
    ports = {address_port(c['bind_addr'])} if c.get('bind_addr') else set()
    for entry in c.get('ports', []):
        left = entry.split('=', 1)[0].strip().rsplit(':', 1)[-1].strip()
        m = re.fullmatch(r'(\d+)(?:-(\d+))?', left)
        if not m:
            raise ValueError('Unsupported BackPack port syntax')
        a, b = int(m[1]), int(m[2] or m[1])
        if not 1 <= a <= b <= 65535:
            raise ValueError('Invalid port range')
        ports.update(range(a, b + 1))
    return ports


def safe_server(c):
    # Adding a mapping to UDP/mixed/PROXY configurations is not safe.
    return (c.get('port_protocol', 'tcp') == 'tcp' and not c.get('accept_udp', False)
            and not c.get('proxy_protocol', False) and
            isinstance(c.get('ports'), list) and all(isinstance(p, str) for p in c['ports']))


def add_mapping(body, mapping):
    """Only edit a standard BackPack [server] ports array; verify all other TOML is unchanged."""
    old = tomllib.loads(body)
    if mapping in old['server']['ports']:
        return body
    start = re.search(r'^\[server\][ \t]*(?:#.*)?$', body, re.M)
    if not start:
        raise ValueError('No server section')
    end = re.search(r'^\s*\[', body[start.end():], re.M)
    # BackPack writes a simple array of quoted strings; reject exotic shapes.
    stop = start.end() + end.start() if end else len(body)
    m = re.search(r'^([ \t]*ports[ \t]*=[ \t]*)\[([^\]]*)\]', body[start.end():stop], re.M)
    if not m:
        raise ValueError('Unsupported port list')
    a, b = start.end()+m.start(2), start.end()+m.end(2)
    replacement = ',\n'.join('    '+json.dumps(x) for x in old['server']['ports']+[mapping])
    new = body[:a]+'\n'+replacement+',\n'+body[b:]
    old['server']['ports'].append(mapping)
    if tomllib.loads(new) != old:
        raise ValueError('Unrelated config change')
    return new


def install_mapping(path, mapping):
    original = path.read_text()
    changed = add_mapping(original, mapping)
    if original == changed:
        return
    fd, tmp = tempfile.mkstemp(prefix='.hades-relay-', suffix='.toml', dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as f:
            os.fchmod(f.fileno(), 0o600)
            f.write(changed)
        run('backpack', 'check', '-c', tmp)
        if path.read_text() != original:
            raise ValueError('BackPack config changed concurrently')
        # Backups contain tokens and must never be readable by customers.
        atomic(STATE / (path.stem+'.'+str(time.time_ns())+'.bak'), original)
        os.replace(tmp, path)
        # BackPack watches its config; only this tunnel may reconnect.
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def used_ports():
    used = set()
    for line in run('ss', '-Hlnut', capture=True).splitlines():
        # Netid State Recv-Q Send-Q Local-address:port Peer-address:port
        try:
            used.add(address_port(line.split()[4]))
        except (IndexError, ValueError):
            pass
    for _, c in configs('server'):
        used |= port_numbers(c)
    return used


def choose(used, start, end):
    for port in range(start, end+1):
        if port not in used:
            used.add(port)
            return port
    raise ValueError('Relay port range exhausted')


def valid_host(host):
    try:
        return str(ipaddress.IPv4Address(host)) == host
    except ValueError:
        return bool(HOST.fullmatch(host))


def config_path(value):
    # No interpolation of arbitrary strings into nginx configuration.
    if not re.fullmatch(r'/[A-Za-z0-9_./-]+', value):
        raise ValueError('Invalid certificate path')
    return value


def server_block(cfg, record):
    local, port = int(record['local']), int(record['port'])
    pin = STATE / f'pin-{port}.pem'
    return f'''server {{
    listen 0.0.0.0:{port} ssl;
    server_name {cfg['host']};
    ssl_certificate {cfg['cert']};
    ssl_certificate_key {cfg['key']};
    ssl_protocols TLSv1.2 TLSv1.3;
    access_log off;
    client_max_body_size 160k;
    proxy_ssl_verify on;
    proxy_ssl_trusted_certificate {pin};
    proxy_ssl_name hades-relay.internal;
    proxy_ssl_server_name on;
    proxy_ssl_protocols TLSv1.2 TLSv1.3;
    proxy_set_header Host hades-relay.internal;
    proxy_set_header Authorization $http_authorization;
    proxy_set_header Connection "";
    proxy_cache off;
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 45s;
    location ~ ^/(?:api|health|logo\\.svg|vpn\\.jpg|downloads/openvpn\\.(?:msi|apk))?$ {{
        proxy_pass https://127.0.0.1:{local};
    }}
    location / {{ return 404; }}
}}
'''


def verify_public(cfg, port):
    # Genuine CA + hostname validation, via the local public listener.
    body = run('curl', '--noproxy', '*', '--silent', '--fail', '--max-time', '10',
        '--resolve', f"{cfg['host']}:{port}:127.0.0.1",
        f"https://{cfg['host']}:{port}/health", capture=True)
    if json.loads(body) != {"ok": True, "subscription": True}:
        raise ValueError("Unexpected public health response")


def sync():
    cfg = json.loads((BASE/'config.json').read_text())
    if not valid_host(cfg['host']):
        raise ValueError('Invalid relay hostname')
    for k in ('cert', 'key'):
        config_path(cfg[k])
    statefile = STATE/'allocations.json'
    records = json.loads(statefile.read_text()) if statefile.exists() else {}
    used = used_ports()
    used |= {int(r[k]) for r in records.values() for k in ('local', 'port')}
    ready = {}
    eligible_ports = set()
    for path, c in configs('server'):
        name = path.stem
        if not (cfg['all'] or name in cfg['tunnels'] or any(name.startswith(prefix) for prefix in cfg.get('prefixes', []))) or not safe_server(c):
            continue
        try:
            if not active(name):
                continue
            secret = key(c['token'])
            control = address_port(c['bind_addr'])
            # Identity stays tied to the token and control port. Never recycle old public links.
            identity = hashlib.sha256(secret+str(control).encode()).hexdigest()
            rec = records.get(identity)
            if rec is None:
                rec = {'local': choose(used, 30000, 30999), 'port': choose(used, 28000, 28999)}
                records[identity] = rec
                atomic(statefile, json.dumps(records))
            mapping = f"127.0.0.1:{rec['local']}=127.0.0.1:{LOCAL_PORT}"
            if mapping not in c['ports']:
                # Existing allocations cannot be reassigned to a different listener.
                if rec['local'] in used_ports():
                    raise ValueError('Reserved relay port now busy')
                install_mapping(path, mapping)
                print(f'{name}: subscription mapping added; waiting for reconnect', flush=True)
                continue
            eligible_ports.add(rec['port'])
            fp, pem = exchange(rec['local'], control, cfg['host'], rec['port'], secret, 'probe')
            pin = STATE/f"pin-{rec['port']}.pem"
            if not pin.exists() or pin.read_text() != pem:
                atomic(pin, pem)
            ready[identity] = (rec, control, secret, fp)
        except (OSError, ValueError, TypeError, KeyError, http.client.HTTPException, subprocess.SubprocessError):
            print(f'{name}: subscription relay not ready (check config, backend and port conflicts)', flush=True)
    blocks = {r[0]['port']: server_block(cfg, r[0]) for r in ready.values()}
    previous = ROUTES.read_text() if ROUTES.exists() else ''
    # Keep a verified route during a transient outage, but never activate it without a fresh proof.
    # Retain only routes for still-selected active tunnels with the exact mapping.
    prior = re.findall(r'(?ms)^server \{\n.*?^\}\n', previous)
    ports = {r[0]['port'] for r in ready.values()}
    for block in prior:
        port = int(re.search(r'listen 0\.0\.0\.0:(\d+)', block)[1])
        if port in eligible_ports-ports:
            blocks[port] = block
    desired = ''.join(blocks[p] for p in sorted(blocks))
    # Reload on certificate/pin content changes as well as route changes.
    material = hashlib.sha256(desired.encode()+Path(cfg['cert']).read_bytes()+
                              b''.join(p.read_bytes() for p in sorted(STATE.glob('pin-*.pem')))).hexdigest()
    marker = STATE/'nginx-hash'
    if desired != previous or not marker.exists() or marker.read_text() != material:
        atomic(ROUTES, desired)
        try:
            run('nginx', '-t', '-c', str(NGINX))
            run('systemctl', 'reload-or-restart', 'hades-relay-proxy.service')
        except (OSError, subprocess.SubprocessError):
            atomic(ROUTES, previous)
            raise
        atomic(marker, material)
    for rec, control, secret, fp in ready.values():
        try:
            verify_public(cfg, rec['port'])
            exchange(rec['local'], control, cfg['host'], rec['port'], secret, 'activate', fp)
            print(f"Subscription ready: https://{cfg['host']}:{rec['port']}/", flush=True)
        except (OSError, ValueError, http.client.HTTPException, subprocess.SubprocessError):
            print(f"Subscription port {rec['port']}: verification failed", flush=True)


def main():
    if os.geteuid() != 0:
        raise SystemExit('Run as root')
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['clients', 'sync'])
    args = parser.parse_args()
    if args.action == 'clients':
        print(json.dumps(clients()))
        return
    with (STATE/'manager.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        sync()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Fail closed without revealing configuration contents or token values.
        print('Hades relay: '+type(exc).__name__+'; inspect relay configuration and service logs', file=sys.stderr)
        sys.exit(1)
