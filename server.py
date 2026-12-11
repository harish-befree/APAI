"""Local server for APAI: serves index.html on http://localhost:8765 (no packages needed).
Run:  py server.py
The app keeps AI keys in the browser (Settings), so this server holds no secrets."""
import http.server, os, socketserver, sys

PORT = int(os.environ.get("APAI_PORT", "8765"))
ROOT = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

if __name__ == "__main__":
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as srv:
        print(f"APAI running at http://localhost:{PORT}  (Ctrl+C to stop)")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            sys.exit(0)
