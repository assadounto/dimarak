import runpy, tempfile, unittest, sys, types
from pathlib import Path
from unittest.mock import patch, mock_open
g=runpy.run_path(str(Path(__file__).parent.parent / 'server' / 'stack-router.py'))['switch_proxy'].__globals__
default=':80 {\n root * /usr/share/caddy\n file_server\n}\n'
own='# BEGIN LAUNCHPAD STACK demo\nexample.org {\n reverse_proxy 127.0.0.1:4200\n}\n# END LAUNCHPAD STACK demo\n'
class Switch(unittest.TestCase):
    def test_empty_import_only(self):
        text=default+'\nimport /etc/caddy/launchpad/*.caddy\n'
        with patch.dict(g,admin=lambda *a:''):
            self.assertTrue(g['exclusive_caddy'](text,'demo',[],{},{}))
        with patch.dict(g,admin=lambda *a:'xx' if a[0]=='find' else ''):
            with self.assertRaisesRegex(RuntimeError,'2 site file'):
                g['exclusive_caddy'](text,'demo',[],{},{})
    def test_active_host_and_redaction(self):
        cfg={'apps':{'http':{'servers':{'srv0':{'routes':[{'match':[{'host':['other.test']}],'handle':[{'token':'secret'}]}]}}}}}
        with self.assertRaisesRegex(RuntimeError,'other.test') as ex:
            g['exclusive_caddy'](default,'demo',['example.org'],cfg,cfg)
        self.assertNotIn('secret',str(ex.exception))
        with self.assertRaisesRegex(RuntimeError,'Custom import on line 1'):
            g['exclusive_caddy']('import secret/path','demo',[],{},{})
    def test_changes_to_default(self):
        self.assertTrue(g['exclusive_caddy'](default.replace('file_server','file_server # welcome'),'demo',[],{},{}))
        with self.assertRaisesRegex(RuntimeError,'Unmanaged Caddy rules'):
            g['exclusive_caddy'](default.replace('file_server','reverse_proxy localhost:3000'),'demo',[],{},{})
    def test_exclusive(self):
        check=lambda text:g['exclusive_caddy'](text,'demo',['example.org'],{}, {})
        self.assertTrue(check(default+own))
        for text in [own.replace('example.org','other.test'),'import sites/*',default+'other.test { }',':80 { respond ok }']:
            with self.assertRaises(RuntimeError):check(text)
        with self.assertRaises(RuntimeError):g['exclusive_caddy'](own,'demo',['example.org'],{}, {'apps':{}})
    def trial(self,action,fail=False):
        events=[]
        def call(*args):
            events.append(' '.join(args))
            return ''
        def verify(urls):
            events.append('https')
            if fail:raise RuntimeError('502')
        with tempfile.TemporaryDirectory() as temp,patch.dict(sys.modules,fcntl=types.SimpleNamespace(LOCK_EX=1,LOCK_NB=2,flock=lambda *a:None)),patch.dict(g,open=mock_open(),run=call,admin=call,verify=verify,inspect=lambda *a:('own',None,[]),switch_guard=lambda *a:(default,['web'])),patch.object(g['subprocess'],'run',return_value=types.SimpleNamespace(stdout='enabled')):
            try:g['switch_proxy']('demo',Path(temp),action,['https://example.org/'])
            except RuntimeError as e:
                if not fail:raise
                self.assertEqual(str(e),'502')
            self.assertEqual(next(Path(temp).glob('Caddyfile.backup.*')).read_text(),default)
        return events
    def test_remove_after_healthy(self):
        actions=self.trial('remove')
        self.assertTrue(actions[0].endswith('300 web'))
        self.assertLess(actions.index('https'),actions.index('systemctl disable caddy'))
        self.assertEqual(actions[-1],'dpkg --remove caddy')
    def test_disable(self):
        self.assertEqual(self.trial('disable')[-1],'systemctl disable caddy')
    def test_rollback(self):
        actions=self.trial('remove',True)
        self.assertTrue(any(a.endswith('rm -s -f proxy') for a in actions))
        self.assertNotIn('dpkg --remove caddy',actions)
        self.assertEqual(actions[-1],'systemctl start caddy')

if __name__=='__main__':unittest.main()
