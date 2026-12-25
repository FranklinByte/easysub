import importlib
import os
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient


class StaticSafetyTests(unittest.TestCase):
    def setUp(self):
        self.previous_dir = os.getcwd()
        self.temp = tempfile.TemporaryDirectory()
        os.chdir(self.temp.name)
        Path('frontend_dist').mkdir()
        Path('frontend_dist/index.html').write_text('safe SPA index', encoding='utf-8')
        Path('frontend_dist/assets').mkdir()
        Path('frontend_dist/assets/index-abc.js').write_text('current bundle', encoding='utf-8')
        Path('frontend_dist/icon.png').write_bytes(b'png')
        Path('secret.txt').write_text('outside-secret-content', encoding='utf-8')
        from app import main
        self.main = importlib.reload(main)
        self.client = TestClient(self.main.app)

    def tearDown(self):
        self.client.close()
        os.chdir(self.previous_dir)
        importlib.reload(self.main)
        self.temp.cleanup()

    def test_encoded_traversals_return_spa_without_secret(self):
        for path in ('/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt'):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertNotIn('outside-secret-content', response.text)
                self.assertEqual(response.text, 'safe SPA index')

    def test_index_and_frontend_route_return_index(self):
        for path in ('/index.html', '/missing/frontend/route'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.text, 'safe SPA index')

    def test_new_deploys_never_leave_a_blank_page(self):
        for path in ('/', '/carpool', '/index.html'):
            self.assertEqual(self.client.get(path).headers['cache-control'], 'no-cache')
        current = self.client.get('/assets/index-abc.js')
        self.assertEqual((current.text, current.headers['cache-control']), ('current bundle', 'public, max-age=31536000, immutable'))
        # 旧首页引用的脚本已经不在了：让页面自己刷新，而不是 404 空白
        stale = self.client.get('/assets/index-old.js')
        self.assertEqual((stale.status_code, stale.headers['cache-control']), (200, 'no-store'))
        self.assertIn('location.reload()', stale.text)
        self.assertIn('javascript', stale.headers['content-type'])
        self.assertEqual(self.client.get('/assets/missing.css').status_code, 404)
        self.assertIn('max-age=86400', self.client.get('/icon.png').headers['cache-control'])


class IconSafetyTests(unittest.TestCase):
    setUp = StaticSafetyTests.setUp
    tearDown = StaticSafetyTests.tearDown

    def test_public_site_is_locked_down(self):
        for path in ('/', '/dashboard', '/index.html'):
            headers = self.client.get(path).headers
            self.assertIn("script-src 'self';", headers['content-security-policy'])
            self.assertIn("frame-ancestors 'none'", headers['content-security-policy'])
            self.assertEqual((headers['x-frame-options'], headers['cache-control']), ('DENY', 'no-cache'))
        for path in ('/docs', '/redoc', '/openapi.json'):  # 关掉以后落到前端页面
            self.assertEqual(self.client.get(path).text, 'safe SPA index')
        r = self.client.get('/api/health', headers={'Origin': 'https://evil.example'})
        self.assertNotIn('access-control-allow-origin', r.headers)

    def test_uploaded_svg_is_sandboxed_when_opened_directly(self):
        from app.deps import get_current_user
        from app.models import User
        self.main.app.dependency_overrides[get_current_user] = lambda: User(id=7)
        svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        response = self.client.post('/api/icons/upload', files={'file': ('icon.svg', svg, 'image/svg+xml')})
        self.assertEqual(response.status_code, 200, response.text)
        response = self.client.get(response.json()['url'])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, svg)
        self.assertEqual(response.headers.get('Content-Security-Policy'), "default-src 'none'; style-src 'unsafe-inline'; sandbox")
        self.assertEqual(response.headers.get('X-Content-Type-Options'), 'nosniff')
        cached = self.client.get(response.url, headers={'If-None-Match': response.headers['etag']})
        self.assertEqual(cached.status_code, 304)
        self.assertIn('sandbox', cached.headers.get('Content-Security-Policy', ''))
        self.assertEqual(cached.headers.get('X-Content-Type-Options'), 'nosniff')
