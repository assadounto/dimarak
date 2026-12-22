import runpy, unittest, signal, time
from pathlib import Path
from unittest.mock import patch
g=runpy.run_path(str(Path(__file__).parent.parent / 'server' / 'stack-router.py'))['migrate'].__globals__

class Migration(unittest.TestCase):
    def test_shared_container(self):
        item={'Name':'/launchpad-shared-caddy','Config':{'Labels':{g['SHARED_LABEL']:'1'}},
              'HostConfig':{'NetworkMode':'host'},'State':{'Running':True},
              'Mounts':[{'Type':'bind','Source':'/var/lib/vps-launchpad/shared-caddy-123_ab/etc','Destination':'/etc/caddy'}],
              'Args':['run','--config','/etc/caddy/Caddyfile']}
        self.assertEqual(g['classify']('demo',Path('/test'),[item],'ports',[])[0],'docker-caddy')
        self.assertIsNone(g['external'](item)[1])
        with self.assertRaises(RuntimeError):g['classify']('demo',Path('/test'),[item],'ports',['caddy'])
    def test_preserve_login(self):
        with patch.dict(g,site_status=lambda host:'401'):
            self.assertEqual(g['site_checks'](['login.test']),{'login.test':'401'})
            with self.assertRaises(RuntimeError):g['site_checks'](['login.test'],{'login.test':'200'})
    def test_route_signature(self):
        upstream={'dial':'127.0.0.1:9031'}
        route={'match':[{'host':['demo.test']}],'handle':[{'handler':'reverse_proxy','upstreams':[upstream]}]}
        cfg={'apps':{'http':{'servers':{'srv0':{'listen':[':443'],'routes':[route]}}}}}
        self.assertEqual(g['route_signature'](cfg),(['demo.test'],['127.0.0.1:9031']))
        upstream['dial']='unix//private.sock'
        with self.assertRaises(RuntimeError):g['route_signature'](cfg)
    @unittest.skipUnless(hasattr(signal,'SIGHUP'),'Linux')
    def test_handoff(self):
        for status in ['401','502']:
            events=[]
            def call(*args):
                events.append(' '.join(args))
                return 'true'
            with patch.dict(g,admin=call,run=call,site_status=lambda h:status,verify=lambda urls:events.append('verified')),patch.object(time,'sleep'):
                try:g['cutover']('id',['existing.test'],{'existing.test':'401'},[],True)
                except RuntimeError:self.assertEqual(status,'502')
                if status=='401':
                    self.assertLess(events.index('verified'),events.index('systemctl disable caddy'))
                else:
                    self.assertNotIn('systemctl disable caddy',events)
                    self.assertEqual(events[-1],'systemctl start caddy')
                    self.assertIn('docker rm -f id',events)
if __name__=='__main__':unittest.main()
