"""Installs a signed .wgt on a Samsung TV in Developer Mode over Wi-Fi, without Samsung's sdb.

Uses the SDB client class from free-my-tv's tizen/install.py (MIT, see vendor/LICENSE-free-my-tv).
usage: install_wgt.py <vendor/freemytv_install.py> <tv-ip> <app.wgt> <package-id> <app-id>
"""
import importlib.util, os, re, sys

spec = importlib.util.spec_from_file_location('fmt_install', sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
ip, wgt, package, app_id = sys.argv[2:6]

s = m.Sdb(ip)
caps = s.capabilities()
print('Connected: Tizen %s' % caps.get('platform_version', '?'), flush=True)
remote = caps.get('sdk_toolpath', '/home/owner/share/tmp/sdk_tools').rstrip('/') + '/' + os.path.basename(wgt)
data = open(wgt, 'rb').read()
print('Copying %d bytes to the TV ...' % len(data), flush=True)
s.push(remote, data)
print('Installing ...', flush=True)
out = s.shell('0 vd_appinstall %s %s' % (package, remote), r'spend time', 120)
print(out.strip())
if not re.search(r'install completed', out):
    sys.exit('INSTALL FAILED (a different author certificate? uninstall the app on the TV first)')
print(s.shell('0 was_execute ' + app_id, r'launched|spend time', 20).strip())
print('OK: installed and launched')
