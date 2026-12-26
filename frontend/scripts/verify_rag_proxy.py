"""Verify the frontend's actual same-origin API proxy and Vite route."""
import sys
from urllib.request import urlopen
from backend.scripts import verify_rag_api

ORIGIN = "http://127.0.0.1:5173"


def main():
    if sys.argv[1:] not in ([], ["--model-offline"]):
        raise SystemExit("Usage: python3 -B -m frontend.scripts.verify_rag_proxy [--model-offline]")
    if not sys.argv[1:]:
        with urlopen(ORIGIN + "/assistant", timeout=10) as response:
            assert response.status == 200 and 'id="root"' in response.read().decode()
        with urlopen(ORIGIN + "/src/pages/RagAssistant.jsx", timeout=15) as response:
            assert response.status == 200 and "RAG Learning Assistant" in response.read().decode()
        print("Vite assistant route and transformed React module: PASS")
    # Reuse the proven ST-002-04 real integration assertions through Vite.
    verify_rag_api.URL = ORIGIN + "/api/rag/ask"
    verify_rag_api.main()


if __name__ == "__main__":
    main()
