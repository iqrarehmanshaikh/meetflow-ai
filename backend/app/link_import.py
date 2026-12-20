"""Import public recording files without accessing private network hosts."""
import ipaddress
import socket
from urllib.parse import urlsplit, urlunsplit, urljoin, parse_qs, urlencode

import httpx


def recording_url(value: str) -> str:
    p = urlsplit(value.strip())
    if p.hostname == 'drive.google.com':
        parts = p.path.split('/')
        ident = parts[3] if len(parts) > 3 and parts[1:3] == ['file', 'd'] else parse_qs(p.query).get('id', [''])[0]
        if not ident or not all(c.isalnum() or c in '-_' for c in ident):
            raise ValueError('Use a public Google Drive file link.')
        return 'https://drive.usercontent.google.com/download?' + urlencode({'id': ident, 'export': 'download', 'confirm': 't'})
    return value.strip()


def public_target(value: str):
    p = urlsplit(value)
    if p.scheme != 'https' or not p.hostname or p.username or p.password or p.port not in (None, 443):
        raise ValueError('Use a public HTTPS recording link.')
    host = p.hostname.encode('idna').decode('ascii')
    try:
        addresses = {entry[4][0] for entry in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)}
    except OSError as exc:
        raise ValueError('The recording host could not be reached.') from exc
    if not addresses or any(not ipaddress.ip_address(a).is_global for a in addresses):
        raise ValueError('Private and local network links are not supported.')
    address = sorted(addresses)[0]
    authority = '[' + address + ']' if ':' in address else address
    return urlunsplit(('https', authority, p.path or '/', p.query, '')), host


def download_recording(value, destination, max_bytes):
    url = recording_url(value)
    with httpx.Client(timeout=httpx.Timeout(30, connect=10), trust_env=False, follow_redirects=False) as client:
        for _ in range(6):
            target, host = public_target(url)
            with client.stream('GET', target, headers={'Host': host, 'Connection': 'close', 'Accept': 'audio/*,video/*,application/octet-stream'},
                               extensions={'sni_hostname': host}) as response:
                if response.is_redirect:
                    location = response.headers.get('location')
                    if not location: raise ValueError('The recording link redirected without a destination.')
                    url = urljoin(url, location)
                    continue
                if response.status_code != 200:
                    raise ValueError('The recording is unavailable. Check its sharing permissions.')
                content_type = response.headers.get('content-type', '').split(';')[0].lower()
                if not (content_type.startswith(('audio/', 'video/')) or content_type == 'application/octet-stream'):
                    raise ValueError('This link opens a webpage or requires sign-in. Use a public recording file link.')
                length = response.headers.get('content-length', '')
                if length.isdigit() and int(length) > max_bytes: raise ValueError('Recording exceeds the size limit.')
                size = 0
                with destination.open('xb') as output:
                    for chunk in response.iter_bytes():
                        size += len(chunk)
                        if size > max_bytes: raise ValueError('Recording exceeds the size limit.')
                        output.write(chunk)
                if not size: raise ValueError('The recording file is empty.')
                return size, content_type
    raise ValueError('The recording link redirected too many times.')
