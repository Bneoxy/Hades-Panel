import importlib.util
import tomllib
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('relay', 'relay-manager.py')
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)

BODY = '''[server]
bind_addr = "0.0.0.0:10445"
transport = "xdi"
token = "example-test-only-token-000000000000"
port_protocol = "tcp"
accept_udp = false
kcp_mtu = 1000
ports = [
    "5050",
    "5060",
]
'''
MAP = '127.0.0.1:30000=127.0.0.1:18787'

class RelayTests(unittest.TestCase):
    def test_mapping_preserves_other_settings(self):
        new = r.add_mapping(BODY, MAP)
        old = tomllib.loads(BODY)
        old['server']['ports'].append(MAP)
        self.assertEqual(tomllib.loads(new), old)
        self.assertEqual(r.add_mapping(new, MAP), new)
        self.assertEqual(r.port_numbers(old['server']), {10445, 5050, 5060, 30000})
        self.assertTrue(r.safe_server(old['server']))
        self.assertFalse(r.safe_server(dict(old['server'], accept_udp=True)))
        self.assertFalse(r.safe_server(dict(old['server'], proxy_protocol=True)))
        self.assertFalse(r.safe_server(dict(old['server'], port_protocol='udp')))

    def test_collision_and_host(self):
        used = {28000, 28001}
        self.assertEqual(r.choose(used, 28000, 28003), 28002)
        self.assertEqual(r.choose(used, 28000, 28003), 28003)
        with self.assertRaises(ValueError):
            r.choose(used, 28000, 28003)
        self.assertTrue(r.valid_host('gateway.example.org'))
        self.assertFalse(r.valid_host('x; include /etc/passwd;'))

    def test_nginx_route(self):
        block = r.server_block(dict(host='gateway.example.org', cert='/cert.pem', key='/key.pem'), dict(local=30000, port=28000))
        self.assertIn('proxy_ssl_verify on;', block)
        self.assertIn('proxy_pass https://127.0.0.1:30000;', block)
        self.assertIn('access_log off;', block)
        self.assertIn('location / { return 404; }', block)
        self.assertNotIn('relay-control', block)
        self.assertNotIn('dashboard', block)
        with patch.object(r, 'run', return_value='{"ok":true}') as run:
            with self.assertRaises(ValueError):
                r.verify_public({'host':'gateway.example.org'}, 28000)
            self.assertNotIn('-k', run.call_args.args)

if __name__ == '__main__':
    unittest.main()
