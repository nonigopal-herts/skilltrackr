import copy
import json
from threading import Thread
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from parsing.canvas_mock_server import FIXTURE, MOCK_TOKEN, make_server
from parsing.canvas_client import CanvasClient, CanvasError, content_digest, html_to_text


class MockCanvasTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = make_server(0)
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def test_actual_http_bearer_and_unknown_path(self):
        for endpoint, auth, status in [("/api/v1/courses","wrong",401),("/api/v1/courses/999/modules",MOCK_TOKEN,404),
                                       ("/api/v1/courses?per_page=0",MOCK_TOKEN,400)]:
            with self.subTest(endpoint=endpoint):
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(self.base+endpoint,headers={"Authorization":"Bearer "+auth}),timeout=3)
                self.assertEqual(error.exception.code,status)

    def test_real_link_pagination(self):
        client=CanvasClient(self.base,per_page=1)
        self.assertEqual([c["id"] for c in client.pages("/api/v1/courses")],[7001,7002,7003])
        self.assertEqual(client.requests,3)

    def test_full_actual_snapshot_and_reproducibility(self):
        first=CanvasClient(self.base).snapshot()
        second=CanvasClient(self.base,per_page=1).snapshot()
        self.assertEqual(first["modules"],second["modules"])
        self.assertEqual(first["content_sha256"],second["content_sha256"])
        self.assertEqual(first["content_sha256"],content_digest(first["modules"]))
        self.assertEqual(first["stats"]["modules_importable"],4)
        self.assertEqual(first["stats"]["documents_importable"],6)
        self.assertEqual(first["stats"]["courses_skipped"],1)
        self.assertEqual(first["stats"]["modules_skipped"],1)
        self.assertEqual(first["stats"]["unpublished_items_skipped"],1)
        self.assertEqual(first["stats"]["unpublished_pages_skipped"],1)
        self.assertEqual(first["stats"]["non_page_items_skipped"],1)
        self.assertGreater(second["stats"]["http_requests"],first["stats"]["http_requests"])
        text=json.dumps(first)
        for marker in ["HIDDEN_ITEM_MARKER","HIDDEN_PAGE_MARKER","HIDDEN_MODULE_MARKER","HIDDEN_COURSE_MARKER",
                       "MOCK_SCRIPT_MARKER","MOCK_STYLE_MARKER","not-fetched",MOCK_TOKEN]:
            self.assertNotIn(marker,text)

    def test_html_plain_text_and_no_resource_fetch(self):
        self.assertEqual(html_to_text("<p>A &amp; B</p><script>bad</script><p>Next <a href='http://example.invalid'>link</a></p>"),
                         "A & B\nNext link")
        with self.assertRaises(CanvasError):
            html_to_text("<style>hidden</style>")

    def test_no_real_canvas_origin(self):
        for base in ["https://canvas.example.invalid","http://localhost:8021","http://127.0.0.1:8021/path",
                     "http://user@127.0.0.1:8021"]:
            with self.subTest(base=base):
                with self.assertRaises(CanvasError):
                    CanvasClient(base)
        with self.assertRaisesRegex(CanvasError,"HTTP 401"):
            CanvasClient(self.base,token="wrong").snapshot()

    def test_duplicate_fixture_ids_fail_closed(self):
        data=copy.deepcopy(json.loads(FIXTURE.read_text()))
        data["courses"].append(data["courses"][0])
        server=make_server(0,data)
        thread=Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            with self.assertRaisesRegex(CanvasError,"Duplicate"):
                CanvasClient(f"http://127.0.0.1:{server.server_port}").snapshot()
        finally:
            server.shutdown();server.server_close();thread.join()

    def test_unsafe_and_looping_next_links_refused(self):
        for mode in ("external","loop","redirect"):
            class Handler(BaseHTTPRequestHandler):
                def log_message(self,*args):pass
                def do_GET(self):
                    if mode=="redirect":
                        self.send_response(302);self.send_header("Location","http://example.invalid/");self.end_headers()
                        return
                    self.send_response(200)
                    self.send_header("Content-Type","application/json")
                    next_url="http://example.invalid/api/v1/courses" if mode=="external" else f"http://127.0.0.1:{self.server.server_port}{self.path}"
                    self.send_header("Link",f'<{next_url}>; rel="next"')
                    self.end_headers();self.wfile.write(b'[]')
            server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
            thread=Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                with self.subTest(mode=mode):
                    with self.assertRaises(CanvasError):
                        CanvasClient(f"http://127.0.0.1:{server.server_port}").pages("/api/v1/courses")
            finally:
                server.shutdown();server.server_close();thread.join()


if __name__ == "__main__":
    unittest.main()
