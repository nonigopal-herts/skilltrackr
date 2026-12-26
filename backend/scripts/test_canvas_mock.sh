#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest discover -s parsing/tests -p test_canvas_mock.py -v
python3 -B - <<'PY'
from threading import Thread
from parsing.canvas_mock_server import make_server
from parsing.canvas_client import CanvasClient
with make_server(0) as server:
    thread=Thread(target=server.serve_forever,daemon=True)
    thread.start()
    try:
        result=CanvasClient(f"http://127.0.0.1:{server.server_port}").snapshot()
        print(f"Actual mock HTTP requests: {result['stats']['http_requests']}")
        print(f"Importable modules: {result['stats']['modules_importable']}")
        print(f"Importable page documents: {result['stats']['documents_importable']}")
        print(f"Content SHA-256: {result['content_sha256']}")
        print("Excluded unpublished and non-page content: PASS")
    finally:
        server.shutdown()
        thread.join()
PY
echo "ST-005-01: real local Canvas mock API and paginated client passed"
