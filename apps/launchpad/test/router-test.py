import runpy, unittest, sys, json, os, tempfile
from pathlib import Path
from unittest.mock import patch
D=runpy.run_path(str(Path(__file__).parent.parent / 'server' / 'stack-router.py'))
g=D['activate'].__globals__
base=Path('/home/test/.vps-launchpad/stacks/demo')
def container(name='caddy',project='other',wd='/apps/other'):
    return {'Config':{'Image':name,'Labels':{'com.docker.compose.project':project,'com.docker.compose.project.working_dir':wd,'com.docker.compose.service':'proxy'}},'State':{'Running':True},'HostConfig':{'PortBindings':{'80/tcp':[{'HostPort':'80'}],'443/tcp':[{'HostPort':'443'}]}}}
class Routing(unittest.TestCase):
    def test_gateway_before_shared_reload(self):
        info={'path':'/etc/caddy/Caddyfile','kind':'caddy','hosts':['apps.test'],'upstream':None,'edge':'lp-edge-demo'}
        def run(*args):
            if args[0]=='docker':return '127.0.0.1:49000'
            self.assertIn('Host: apps.test',args)
            self.assertEqual(args[-1],'http://127.0.0.1:49000/api/health')
            raise RuntimeError('502')
        with patch.dict(g,check_routes=lambda *a:('',''),run=run,replace=lambda *a:self.fail('changed proxy')):
            with self.assertRaisesRegex(RuntimeError,'private gateway apps.test/api/health'):
                D['activate'](info,'demo',base,['https://apps.test/api/health'])

    def test_public_failure_names_url(self):
        def fail(*args):raise RuntimeError('curl')
        with patch.dict(g,run=fail):
            with self.assertRaisesRegex(RuntimeError,'public HTTPS https://apps.test/'):
                D['verify'](['https://apps.test/'])
    def test_detection(self):
        detect=lambda items,ports,systems: D['classify']('demo',base,items,ports,systems)[0]
        self.assertEqual(detect([],False,[]),'free')
        for s in ['nginx','caddy']:self.assertEqual(detect([],True,[s]),s)
        self.assertEqual(detect([container()],True,[]),'docker-caddy')
        self.assertEqual(detect([container('image','demo',str(base/'release.001'))],True,[]),'own')
        for args in [([],True,[]),([container('traefik')],True,[]),([container()],True,['nginx']),([container('image','demo')],True,[]),([container(),container()],True,[])]:
            with self.assertRaises(RuntimeError):detect(*args)
    def test_collision(self):
        for value in ['dimarak.com','*.dimarak.com','www.dimarak.com:443','APPs.Dimarak.com']:
            with self.assertRaises(RuntimeError):D['conflict'](['dimarak.com','apps.dimarak.com','www.dimarak.com'],value)
        D['conflict'](['apps.dimarak.com'],'admin.notdimarak.com')
    def test_nginx(self):
        def admin(*args,**kw):
            if args[0]=='find':return '/etc/letsencrypt/live/dimarak.com/fullchain.pem\n'
            return 'Hostname dimarak.com does match certificate'
        with patch.dict(g,admin=admin):
            output=D['nginx_routes'](['dimarak.com'],'127.0.0.1:49000')
            self.assertIn('proxy_pass http://127.0.0.1:49000;',output)
        with patch.dict(g,admin=lambda *a:''):
            with self.assertRaises(RuntimeError):D['nginx_routes'](['dimarak.com'],'localhost:9999')
    def test_routes_and_overlay(self):
        cwd=Path.cwd()
        with tempfile.TemporaryDirectory() as tmp:
            os.chdir(tmp)
            try:
                spec={'services':{'proxy':{'ports':[{'published':'80'},{'published':'443'}],'build':{'context':str(Path.cwd())}}}}
                Path('Caddyfile').write_text('demo.test {\n reverse_proxy /api/* api:4100\n reverse_proxy console:3040\n}\n')
                with patch.dict(g,run=lambda *a:json.dumps(spec),admin=lambda *a,**kw:'/etc/caddy/Caddyfile'):
                    D['plan']('demo',base,'free',None,[])
                    self.assertFalse(Path('stack-override.json').exists())
                    D['plan']('demo',base,'nginx',None,[])
                    self.assertIn('127.0.0.1::8080',Path('stack-override.json').read_text())
                    self.assertIn('reverse_proxy /api/* api:4100',Path('stack-internal.caddy').read_text())
                    with patch.dict(g,external=lambda c:('/data/Caddyfile','shared')):
                        D['plan']('demo',base,'docker-caddy',{'Id':'123'},[])
                        override=json.loads(Path('stack-override.json').read_text())
                        self.assertNotIn('ports',override['services']['lp-edge-demo'])
                        self.assertEqual(override['networks']['lp-shared']['name'],'shared')
            finally:os.chdir(cwd)
    def test_preserve_and_rollback(self):
        original='existing.example.org {\n reverse_proxy localhost:3500\n}\n'
        info={'path':'/etc/caddy/Caddyfile','kind':'caddy','hosts':['apps.test'],'upstream':'edge:8080'}
        files=[]
        def fail(*args):raise RuntimeError('HTTPS failed')
        with patch.dict(g,check_routes=lambda *a:(original,original),replace=lambda i,t:files.append(t),reload=lambda i:None,verify=fail,admin=lambda *a:files[-1]):
            with self.assertRaisesRegex(RuntimeError,'HTTPS failed'):D['activate'](info,'demo',base,[])
        self.assertTrue(files[0].startswith(original))
        self.assertEqual(files[-1],original)
        self.assertEqual(D['marked'](files[0],'demo')[0],original)
        self.assertIn('apps.test',D['marked'](files[0],'demo')[1])
if __name__=='__main__':unittest.main()
