"""APAI local server.

Serves the site in ./public and relays AI requests so API keys stay on this computer.
Keys are read from ./.env (never committed). The browser only learns whether a key
is set, never its value.

Run:   py server.py            (then open http://localhost:8765)
Port:  set APAI_PORT in .env to change it.

Routes
  GET  /                      static files from ./public
  GET  /api/config            {"server": true, "claude": bool, "gemini": bool}
  ANY  /api/claude/<path>     -> https://api.anthropic.com/v1/<path>        (adds ANTHROPIC_API_KEY)
  ANY  /api/gemini/<path>     -> https://generativelanguage.googleapis.com/v1beta/<path> (adds GEMINI_API_KEY)
  GET  /api/fetch?url=<url>   fetches a public page from an allowed government site (ATO caps, etc.)

Boundaries
  - Listens on 127.0.0.1 only, so nothing else on the network can use your keys.
  - Refuses /api requests from other websites (Origin / Sec-Fetch-Site checks).
  - /api/fetch only reaches the hosts in FETCH_ALLOW.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(ROOT, 'public')


def load_env(path):
    env = {}
    if not os.path.exists(path):
        return env
    with open(path, encoding='utf-8-sig') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            v = v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in '"\'':
                v = v[1:-1]
            env[k.strip()] = v
    return env


ENV = {**load_env(os.path.join(ROOT, '.env'))}
for k in ('ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'APAI_PORT'):
    if not ENV.get(k) and os.environ.get(k):
        ENV[k] = os.environ[k]

PORT = int(ENV.get('APAI_PORT') or 8765)
ANTHROPIC_KEY = ENV.get('ANTHROPIC_API_KEY', '').strip()
GEMINI_KEY = ENV.get('GEMINI_API_KEY', '').strip()

UPSTREAM = {
    'claude': 'https://api.anthropic.com/v1/',
    'gemini': 'https://generativelanguage.googleapis.com/v1beta/',
}
FETCH_ALLOW = ('gov.au',)  # the host must be gov.au or end in .gov.au
DROP_REQ = {'host', 'origin', 'referer', 'cookie', 'connection', 'content-length', 'accept-encoding',
            'x-api-key', 'x-goog-api-key', 'authorization', 'anthropic-dangerous-direct-browser-access'}
PASS_RESP = {'content-type', 'cache-control', 'retry-after', 'request-id',
             'anthropic-ratelimit-requests-remaining', 'anthropic-ratelimit-tokens-remaining'}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=PUBLIC, **kw)

    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
                      '.md': 'text/markdown; charset=utf-8', '.json': 'application/json; charset=utf-8',
                      '.html': 'text/html; charset=utf-8'}

    def log_message(self, fmt, *args):
        # Never log query strings (they can carry a key on the Gemini route).
        sys.stderr.write('%s %s\n' % (self.command, self.path.split('?', 1)[0]))

    # ---------- helpers ----------
    def send_json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def same_origin(self):
        site = self.headers.get('Sec-Fetch-Site')
        if site and site not in ('same-origin', 'none'):
            return False
        origin = self.headers.get('Origin')
        if origin:
            host = urllib.parse.urlsplit(origin).netloc
            return host == self.headers.get('Host')
        return True

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(n) if n else None

    def relay(self, req):
        try:
            resp = urllib.request.urlopen(req, timeout=900)
        except urllib.error.HTTPError as e:
            resp = e
        except Exception as e:  # network failure
            return self.send_json(502, {'error': {'message': f'local server could not reach the provider: {e.__class__.__name__}'}})
        self.send_response(resp.status if hasattr(resp, 'status') else resp.code)
        for k, v in resp.headers.items():
            if k.lower() in PASS_RESP:
                self.send_header(k, v)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        self.end_headers()
        try:
            while True:
                chunk = resp.read1(16384) if hasattr(resp, 'read1') else resp.read(16384)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass  # the page stopped the request
        finally:
            resp.close()
        self.close_connection = True

    # ---------- routes ----------
    def api(self):
        parts = urllib.parse.urlsplit(self.path)
        path = parts.path
        if not self.same_origin():
            return self.send_json(403, {'error': {'message': 'requests from other websites are not allowed'}})
        if path == '/api/config':
            return self.send_json(200, {'server': True, 'claude': bool(ANTHROPIC_KEY), 'gemini': bool(GEMINI_KEY)})
        if path == '/api/fetch' and self.command == 'GET':
            url = urllib.parse.parse_qs(parts.query).get('url', [''])[0]
            u = urllib.parse.urlsplit(url)
            host = (u.hostname or '').lower()
            if u.scheme != 'https' or not any(host == h or host.endswith('.' + h) for h in FETCH_ALLOW):
                return self.send_json(403, {'error': {'message': 'that site is not on the allowed list'}})
            return self.relay(urllib.request.Request(url, headers={'User-Agent': 'APAI-local/1.0'}))
        for name in UPSTREAM:
            prefix = f'/api/{name}/'
            if path.startswith(prefix):
                key = ANTHROPIC_KEY if name == 'claude' else GEMINI_KEY
                env = 'ANTHROPIC_API_KEY' if name == 'claude' else 'GEMINI_API_KEY'
                if not key:
                    return self.send_json(503, {'error': {'message': f'no API key on the local server: add {env} to the .env file and restart it'}})
                q = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True) if k != 'key']
                url = UPSTREAM[name] + path[len(prefix):] + ('?' + urllib.parse.urlencode(q) if q else '')
                headers = {k: v for k, v in self.headers.items() if k.lower() not in DROP_REQ}
                if name == 'claude':
                    headers['x-api-key'] = key
                    headers.setdefault('anthropic-version', '2023-06-01')
                else:
                    headers['x-goog-api-key'] = key
                return self.relay(urllib.request.Request(url, data=self.body(), headers=headers, method=self.command))
        return self.send_json(404, {'error': {'message': 'unknown API route'}})

    def do_GET(self):
        if self.path.startswith('/api/'):
            return self.api()
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith('/api/'):
            return self.api()
        self.send_error(405)

    def end_headers(self):
        if not self.path.startswith('/api/'):
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print(f'APAI running at http://localhost:{PORT}')
    print(f'  Anthropic key: {"set" if ANTHROPIC_KEY else "not set"}   Gemini key: {"set" if GEMINI_KEY else "not set"}   (edit .env to change)')
    print('  Press Ctrl+C to stop.')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
