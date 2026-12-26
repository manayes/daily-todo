"""PC에서 앱을 열어 보기 위한 로컬 서버.

    python serve.py          → http://localhost:5173

윈도우의 기본 `python -m http.server`는 .js 파일을 text/plain으로 보내는
경우가 있어 모듈 스크립트가 막힌다. 여기서는 파일 형식을 직접 지정한다.
"""
import http.server
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5173


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json',
        '.webmanifest': 'application/manifest+json',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
    }

    def end_headers(self):
        # 고친 내용이 바로 보이도록 브라우저 캐시를 쓰지 않는다.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler) as server:
        print(f'http://localhost:{PORT}')
        server.serve_forever()
