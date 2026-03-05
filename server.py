# server.py — простой локальный сервер для DragonSpeaker
# Запуск: python server.py
# Затем открыть: http://localhost:8000

import http.server
import socketserver
import webbrowser

PORT = 8000

Handler = http.server.SimpleHTTPRequestHandler

with socketserver.TCPServer(("", PORT), Handler) as httpd:
    url = f"http://localhost:{PORT}"
    print("Serving at", url)
    try:
        webbrowser.open(url)
    except Exception:
        pass
    httpd.serve_forever()
