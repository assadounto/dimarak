"""Generate a Dockerfile for conventional web projects. Never run project code on the host."""
import json
import re
import sys
from pathlib import Path


def regular(file):
    return not file.is_symlink() and file.is_file()


def read(file):
    if not regular(file) or file.stat().st_size > 1048576:
        raise ValueError("Expected a regular manifest up to 1 MB.")
    return file.read_text(encoding="utf-8-sig")


def caddy(spa):
    return """FROM caddy:2-alpine
COPY --from=0 /site/ /srv/
RUN printf '%s\\n' ':{$PORT} {' ' root * /srv' ' encode gzip' """ + ("' try_files {path} /index.html'" if spa else "") + """ ' file_server' '}' > /etc/caddy/Caddyfile
"""


def recipe(root, node):
    files = {p.name for p in root.iterdir() if regular(p)}
    has = files.__contains__
    if has("Dockerfile"):
        return None
    if files.intersection({"artisan", "composer.json", "index.php"}):
        public = has("artisan") or regular(root / "public/index.php")
        docroot = "/var/www/html/public" if public else "/var/www/html"
        return """FROM php:8.3-apache
RUN apt-get update && apt-get install -y --no-install-recommends git unzip libzip-dev libpq-dev libicu-dev libonig-dev && docker-php-ext-install pdo_mysql pdo_pgsql zip intl bcmath mbstring && a2enmod rewrite && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /var/www/html
COPY --chown=www-data:www-data . .
RUN if [ -f composer.json ]; then COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader; fi && chown -R www-data:www-data .
RUN sed -i 's|DocumentRoot /var/www/html|DocumentRoot """ + docroot + """|' /etc/apache2/sites-available/000-default.conf && printf '<Directory """ + docroot + """>\\nAllowOverride All\\n</Directory>\\n<FilesMatch "^\\\\.|^composer\\\\.">\\nRequire all denied\\n</FilesMatch>\\n' >> /etc/apache2/apache2.conf
CMD ["sh","-ec","sed -i s/:80/:$PORT/ /etc/apache2/sites-available/000-default.conf; echo Listen $PORT > /etc/apache2/ports.conf; exec apache2-foreground"]
"""
    if files.intersection({"manage.py","requirements.txt","pyproject.toml","main.py","app.py"}):
        module = next((p for p in ("main","app","server") if has(p+".py")),None)
        django = [p.parent.name for p in root.glob("*/wsgi.py") if not p.parent.is_symlink() and regular(p) and re.fullmatch("[A-Za-z_][A-Za-z0-9_]*",p.parent.name)]
        if has("manage.py") and len(django)==1:
            command="gunicorn --bind 0.0.0.0:$PORT "+django[0]+".wsgi:application"
        elif module:
            src=read(root/(module+".py"))
            if re.search(r"\b(FastAPI|Starlette)\s*\(",src):
                command="uvicorn "+module+":app --host 0.0.0.0 --port $PORT"
            else:
                command="gunicorn --bind 0.0.0.0:$PORT "+module+":app"
        else:
            raise ValueError("Use main.py or app.py with an app object, one Django wsgi.py, or a Dockerfile.")
        deps="pip install --no-cache-dir -r requirements.txt" if has("requirements.txt") else "pip install --no-cache-dir ." if has("pyproject.toml") else "pip install --no-cache-dir "+("fastapi" if command.startswith("uvicorn") else "flask")
        return """FROM python:3.12-slim
WORKDIR /app
COPY . .
RUN """+deps+""" && pip install --no-cache-dir gunicorn uvicorn
USER 10001
CMD """+json.dumps(["sh","-c","exec "+command])+"\n"
    if has("go.mod"):
        return """FROM golang:1-bookworm AS builder
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -o /app .
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /app /app
CMD ["/app"]
"""
    if files.intersection({"pom.xml","build.gradle","build.gradle.kts"}):
        maven=has("pom.xml")
        return ("FROM maven:3-eclipse-temurin-21" if maven else "FROM gradle:8-jdk21") + """
USER root
WORKDIR /src
COPY . .
RUN """+("mvn -B -DskipTests package && cd target" if maven else "gradle --no-daemon build -x test && cd build/libs")+""" && find . -maxdepth 1 -name '*.jar' ! -name '*-plain.jar' ! -name '*-sources.jar' -print > /jars && test "$(wc -l < /jars)" = 1 && cp "$(cat /jars)" /server.jar
FROM eclipse-temurin:21-jre
COPY --from=0 /server.jar /server.jar
USER 10001
CMD ["sh","-c","exec java -Dserver.port=$PORT -jar /server.jar"]
"""
    projects=[p for p in files if p.endswith(".csproj")]
    if projects:
        if len(projects)!=1:
            raise ValueError("Choose the directory of a single .NET app.")
        match=re.search(r"<TargetFramework>net(8|9|10)\.0</TargetFramework>",read(root/projects[0]))
        if not match:
            raise ValueError("Expected one .NET 8, 9 or 10 target.")
        version=match[1]+".0"
        return "FROM mcr.microsoft.com/dotnet/sdk:"+version+"""
WORKDIR /src
COPY . .
RUN dotnet publish -c Release -o /out --use-current-runtime
FROM mcr.microsoft.com/dotnet/aspnet:"""+version+"""
WORKDIR /app
COPY --from=0 /out .
USER app
CMD ["sh","-ec","set -- *.runtimeconfig.json; test $# = 1; exec dotnet \\"${1%.runtimeconfig.json}.dll\\" --urls http://0.0.0.0:$PORT"]
"""
    if has("package.json"):
        pkg=json.loads(read(root/"package.json"))
        deps={**pkg.get("dependencies",{}),**pkg.get("devDependencies",{})}
        web=any(k in deps for k in ("vite","@angular/core","react-scripts","astro"))
        if "next" in deps or not web and "nuxt" not in deps and "@sveltejs/kit" not in deps:
            return node
        node=node.replace('if (!pkg.scripts?.start && !fs.existsSync("server.js"))', 'if (!pkg.scripts?.build)')
        node=node.replace("Add a start script to package.json that runs your server (for example, node dist/server.js).","Add a production build script.")
        node=node.rsplit("CMD ",1)[0]
        if "nuxt" in deps:
            return node+'CMD ["node",".output/server/index.mjs"]\n'
        if "@sveltejs/kit" in deps:
            if "@sveltejs/adapter-node" not in deps:
                raise ValueError("SvelteKit needs adapter-node or a Dockerfile.")
            return node+'CMD ["node","build"]\n'
        return node+"""USER root
RUN set -e; for dir in dist/*/browser dist/browser dist build dist/*; do if [ -f "$dir/index.html" ]; then mv "$dir" /site; exit 0; fi; done; echo 'Missing a static index.html in dist or build'; exit 1
"""+caddy(True)
    if has("index.html"):
        return """FROM debian:bookworm-slim
WORKDIR /src
COPY . .
RUN mkdir /site && find . -type f ! -path '*/.*' -iregex '.*\\.\\(html?\\|css\\|js\\|mjs\\|webmanifest\\|png\\|jpe?g\\|svg\\|gif\\|ico\\|webp\\|avif\\|woff2?\\|ttf\\|mp[34]\\|webm\\|xml\\|wasm\\)' -exec cp --parents '{}' /site/ ';'
"""+caddy(False)
    raise ValueError("Unsupported source. Choose the app directory or provide a Dockerfile.")


if __name__=="__main__":
    try:
        sys.stdout.write(recipe(Path.cwd(),sys.stdin.read()))
    except (ValueError, OSError) as exc:
        sys.exit(str(exc))
