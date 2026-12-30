"""Real loopback HTTP tests; the upstream fixture is deliberately not inference."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
import http.client
import json
import threading
import unittest
from unittest.mock import patch
from pathlib import Path
import tempfile
import importlib.util
import pwa_gateway as gw

TOKEN = "a" * 43
HOST = "computer.private.ts.net"

class Upstream(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.received.append((self.path,self.headers['Origin'],self.headers['X-StudyForge-Studio'],data,self.headers.get('Authorization')))
        if data.get('redirect'):
            self.send_response(302);self.send_header('Location','https://example.invalid/');self.end_headers();return
        payload = b'{"image":"sd15","camera":true,"upscale":true,"ltx":false}' if self.path.endswith('status') else b'\x89PNG\r\n\x1a\nfixture'
        self.send_response(200);self.send_header('Content-Type','application/json' if self.path.endswith('status') else 'image/png');self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)

class GatewayTests(unittest.TestCase):
    def setUp(self):
        self.upstream=ThreadingHTTPServer(('127.0.0.1',0),Upstream);self.upstream.received=[]
        self.gateway=gw.make_server(HOST,TOKEN,port=0,studio_port=self.upstream.server_port)
        for server in (self.upstream,self.gateway):threading.Thread(target=server.serve_forever,daemon=True).start()
    def tearDown(self):
        for server in (self.gateway,self.upstream):server.shutdown();server.server_close()
    def request(self,method='POST',path='/studio/status',body=b'{}',headers=None):
        initial={'Host':HOST,'Origin':gw.ORIGIN,'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json'};initial.update(headers or {})
        conn=http.client.HTTPConnection('127.0.0.1',self.gateway.server_port,timeout=4)
        try:
            conn.request(method,path,body=body,headers=initial);r=conn.getresponse();return r.status,dict(r.getheaders()),r.read()
        finally:conn.close()
    def test_exact_origin_token_and_route(self):
        for headers,path,expected in [({'Origin':'https://evil.example'},'/studio/status',403),({'Authorization':'Bearer wrong'},'/studio/status',401),({'Host':'other.private.ts.net'},'/studio/status',403),({},'/studio/status?x=1',403),({},'/engine/jobs',403)]:
            code,h,_=self.request(headers=headers,path=path);self.assertEqual(code,expected)
            if expected==403:self.assertNotIn('Access-Control-Allow-Origin',h)
        self.assertEqual(self.upstream.received,[])
        code,h,b=self.request();self.assertEqual(code,200);self.assertEqual(h['Access-Control-Allow-Origin'],gw.ORIGIN);self.assertEqual(h['Cache-Control'],'no-store');self.assertEqual(json.loads(b)['image'],'sd15')
        self.assertEqual(self.upstream.received[0],('/api/studio/status',f'http://127.0.0.1:{self.upstream.server_port}','1',{},None))
    def test_preflight_and_binary_response(self):
        code,h,_=self.request('OPTIONS',body=None,headers={'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization, content-type','Access-Control-Request-Private-Network':'true'});self.assertEqual(code,204);self.assertEqual(h['Access-Control-Allow-Private-Network'],'true')
        code,h,_=self.request('OPTIONS',body=None,headers={'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-untrusted'});self.assertEqual(code,403)
        code,h,b=self.request(path='/studio/jobs',body=b'{"mode":"create"}');self.assertEqual(code,200);self.assertEqual(h['Content-Type'],'image/png');self.assertTrue(b.startswith(b'\x89PNG'))
    def test_no_redirect_and_limits(self):
        self.assertEqual(self.request(body=b'{"redirect":true}')[0],502)
        self.assertEqual(self.request(body=b'[]')[0],400)
        with patch.object(gw,'MAX_BODY',4):self.assertEqual(self.request(body=b'{"x":1}')[0],413)
    def test_host_validation(self):
        for invalid in ('https://computer.private.ts.net','evil.example','computer.private.ts.net/test','computer.private.ts.net:443'):
            with self.assertRaises(ValueError):gw.validate_host(invalid)

if __name__=='__main__':unittest.main()
