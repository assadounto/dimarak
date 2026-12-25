"""Smoke tests for generated build instructions. No external services needed."""
import importlib.util
import json
import tempfile
from pathlib import Path
base=Path(__file__).resolve().parents[1]/"server"
spec=importlib.util.spec_from_file_location("automatic",base/"automatic-build.py")
auto=importlib.util.module_from_spec(spec)
spec.loader.exec_module(auto)
script=(base/"deploy-remote.sh").read_text()
node=script.split("<<'DOCKERFILE'\n")[1].split("\nDOCKERFILE")[0]
cases=[
    ({"index.html":""},"FROM caddy"),
    ({"index.php":""},"apache2-foreground"),
    ({"artisan":"","public/index.php":""},"/var/www/html/public"),
    ({"app.py":"app = Flask(__name__)"},"gunicorn"),
    ({"main.py":"app = FastAPI()"},"uvicorn main:app"),
    ({"manage.py":"","sample/wsgi.py":""},"sample.wsgi:application"),
    ({"go.mod":""},"go build"),
    ({"build.gradle":""},"gradle --no-daemon"),
    ({"pom.xml":""},"mvn -B"),
    ({"app.csproj":"<TargetFramework>net8.0</TargetFramework>"},"aspnet:8.0"),
]
for dependency in ("vite","react-scripts","@angular/core","astro","next","nuxt","@sveltejs/kit"):
    manifest={"scripts":{"build":"example"},"dependencies":{dependency:"1","@sveltejs/adapter-node":"1"}}
    cases.append(({"package.json":json.dumps(manifest)},{"next":"server.js","nuxt":".output/server","@sveltejs/kit":'"build"'}.get(dependency,"FROM caddy")))
for files,token in cases:
    with tempfile.TemporaryDirectory() as d:
        root=Path(d)
        for name,value in files.items():
            (root/name).parent.mkdir(exist_ok=True)
            (root/name).write_text(value)
        generated=auto.recipe(root,node)
        assert token in generated,(files,token)
        if "next" in json.loads(files.get("package.json","{}")).get("dependencies",{}):
            assert generated.index("mkdir -p .next/cache") < generated.index("chown -R node:node .next/cache") < generated.index("USER node") < generated.index("test -w .next/cache")
        for line in generated.splitlines():
            if line.startswith("CMD ["):
                json.loads(line[4:])
        (root/"Dockerfile").touch()
        assert auto.recipe(root,node) is None
print(len(cases),"automatic build recipes passed")
