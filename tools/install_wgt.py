"""Installs a signed .wgt on a Samsung TV in Developer Mode over Wi-Fi, without Samsung's sdb.

Uses the SDB client class from free-my-tv's tizen/install.py (MIT, see vendor/LICENSE-free-my-tv).
usage: install_wgt.py <tv-ip> <app.wgt>     install (ids read from the package's config.xml), then open
       install_wgt.py --duid <tv-ip>        print the TV's DUID (needed for the certificate)
"""
import importlib.util, os, re, sys, zipfile

VENDOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vendor', 'freemytv_install.py')
spec = importlib.util.spec_from_file_location('fmt_install', VENDOR)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

if len(sys.argv) == 3 and sys.argv[1] == '--duid':
    print(m.Sdb(sys.argv[2]).shell('0 getduid', r'\w{8,}', 10).strip())
    sys.exit()
if len(sys.argv) != 3:
    sys.exit(__doc__)
ip, wgt = sys.argv[1:3]

with zipfile.ZipFile(wgt) as z:
    tag = re.search(r'<tizen:application[^>]*>', z.read('config.xml').decode('utf-8')).group(0)
app_id = re.search(r'\bid="([^"]+)"', tag).group(1)
package = re.search(r'\bpackage="([^"]+)"', tag).group(1)

s = m.Sdb(ip)
caps = s.capabilities()
print('Connected: Tizen %s' % caps.get('platform_version', '?'), flush=True)
remote = caps.get('sdk_toolpath', '/home/owner/share/tmp/sdk_tools').rstrip('/') + '/' + os.path.basename(wgt)
data = open(wgt, 'rb').read()
print('Copying %d bytes to the TV ...' % len(data), flush=True)
s.push(remote, data)
print('Installing %s ...' % package, flush=True)
out = s.shell('0 vd_appinstall %s %s' % (package, remote), r'spend time', 120)
print(out.strip())
if not re.search(r'install completed', out):
    sys.exit('INSTALL FAILED (a different author certificate? uninstall the app on the TV first)')
out = s.shell('0 was_execute ' + app_id, r'launched|spend time', 20)
print(out.strip())
if 'launched' not in out:
    sys.exit('Installed, but the TV did not confirm that the app opened. Open it from Apps.')
print('OK: installed and launched')
