"""Serve a revisão do Portal apenas na interface local e em leitura."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from runpy import run_path
from urllib.parse import urlsplit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("--port", type=int, default=8088)
    args = parser.parse_args()

    builder = run_path(str(Path(__file__).with_name("build-operational-review.py")))
    page = builder["make_preview"](builder["read_package"](args.zip), local_routes=True).encode()

    class ReviewRequest(BaseHTTPRequestHandler):
        def do_GET(self):
            self.serve(include_body=True)

        def do_HEAD(self):
            self.serve(include_body=False)

        def serve(self, *, include_body):
            path = urlsplit(self.path).path
            if path not in ("/", "/quimicos", "/producao/quimicos", "/producao/costura"):
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            if include_body:
                self.wfile.write(page)

    with ThreadingHTTPServer(("127.0.0.1", args.port), ReviewRequest) as server:
        base = f"http://127.0.0.1:{server.server_port}"
        print(f"Químicos · {base}/producao/quimicos\nCostura · {base}/producao/costura", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
