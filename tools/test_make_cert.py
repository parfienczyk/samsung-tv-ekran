"""Samsung's sign-in callback formats that make_cert._extract must read, and that old keys are never overwritten.
Run: python3 -I -m unittest discover -s tools"""
import importlib.util, json, os, tempfile, unittest, urllib.parse
from unittest import mock

spec = importlib.util.spec_from_file_location('make_cert', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'make_cert.py'))
make_cert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(make_cert)

TOKEN = {'access_token': 'abc123', 'userId': 'u1', 'inputEmailID': 'a@b.c'}


class ExtractTest(unittest.TestCase):
    def check(self, raw):
        data, _ = make_cert._extract(raw)
        self.assertEqual((data.get('access_token'), data.get('userId')), ('abc123', 'u1'))

    def test_form_with_json_in_code(self):          # what Samsung sends (2026-12-08)
        self.check('code=' + urllib.parse.quote(json.dumps(TOKEN)))

    def test_form_with_other_fields(self):
        self.check('state=x&code=' + urllib.parse.quote_plus(json.dumps(TOKEN)) + '&close=true')

    def test_raw_json_in_code(self):
        self.check('code=' + json.dumps(TOKEN))

    def test_no_token(self):
        data, _ = make_cert._extract('error=access_denied')
        self.assertIsNone(data.get('access_token'))


class KeepOldKeysTest(unittest.TestCase):
    def test_refuses_to_overwrite_author_p12(self):
        with tempfile.TemporaryDirectory() as out:
            open(os.path.join(out, 'author.p12'), 'wb').close()
            with mock.patch('sys.argv', ['make_cert.py', 'DUID', '--out', out]), \
                 mock.patch.object(make_cert, 'ensure_ca_certs') as download:
                with self.assertRaises(SystemExit):
                    make_cert.main()
            download.assert_not_called()           # stops before any network call
            self.assertEqual(os.path.getsize(os.path.join(out, 'author.p12')), 0)


if __name__ == '__main__':
    unittest.main()
