const markers=[
  ["artisan","Laravel",8080],["composer.json","PHP",8080],["index.php","PHP",8080],
  ["manage.py","Django",8000],["requirements.txt","Python",8000],["pyproject.toml","Python",8000],
  ["main.py","Python",8000],["app.py","Python",8000],["go.mod","Go",8080],
  ["pom.xml","Java · Maven",8080],["build.gradle","Java · Gradle",8080],["build.gradle.kts","Java · Gradle",8080]
];
export function buildProfile(files,pkg={},python){
  const has=f=>files.includes(f);
  const compose=["compose.yaml","compose.yml","docker-compose.yml","docker-compose.yaml"].find(has);
  const profile=(framework,port,build,start,homepage=false,warning="")=>({framework,port,build,start,homepage,warning,compose});
  if(has("Dockerfile"))return profile("Docker",3000,"docker build","Image entrypoint");
  for(const [marker,label,port] of markers){
    if(!has(marker))continue;
    if(label==="Python"&&python)return profile(python,port,"Install Python dependencies",python==="Flask"?"Gunicorn · WSGI":"Uvicorn · ASGI");
    if(port===8000)return profile(label,port,"Install Python dependencies",has("manage.py")?"Gunicorn · WSGI":"Detect ASGI or WSGI",has("manage.py"));
    if(label==="PHP"||label==="Laravel")return profile(label,port,has("composer.json")?"Composer install":"Copy website","Apache",true);
    if(label==="Go")return profile(label,port,"go build","Compiled server");
    return profile(label,port,has("pom.xml")?"Maven package":"Gradle build","java -jar");
  }
  if(files.some(f=>f.endsWith(".csproj")))return profile(".NET",8080,"dotnet publish","ASP.NET Core");
  if(!has("package.json")){
    if(has("index.html"))return profile("Static HTML",8080,"Copy public assets","Caddy",true);
    if(compose)return profile("Docker Compose",3000,"Multi-service stack","Launchpad CLI",false,"Import this stack through the CLI.");
    throw Error("No supported build files found. Check the source folder or add a Dockerfile.");
  }
  const deps={...pkg.devDependencies,...pkg.dependencies};
  const manager=pkg.packageManager?.split("@")[0]||(has("pnpm-lock.yaml")?"pnpm":"npm");
  const framework=Object.entries({next:"Next.js",nuxt:"Nuxt",astro:"Astro","@angular/core":"Angular","@sveltejs/kit":"SvelteKit","react-scripts":"Create React App",vite:"Vite","@nestjs/core":"NestJS",express:"Express",fastify:"Fastify"}).find(([key])=>deps[key])?.[1]||"Node.js";
  const web=["Vite","Create React App","Angular","Astro"].includes(framework);
  const label=framework==="Vite"?(deps.vue?"Vue · Vite":deps.react?"React · Vite":"Vite"):framework;
  const start=web?"Caddy · static output":framework==="Nuxt"?"node .output/server/index.mjs":framework==="SvelteKit"?"node build":pkg.scripts?.start?manager+" start":has("server.js")?"node server.js":"Missing start script";
  const warning=!["npm","pnpm"].includes(manager)?"Provide a Dockerfile for "+manager:framework==="SvelteKit"&&!deps["@sveltejs/adapter-node"]?"Configure adapter-node for SvelteKit.":start==="Missing start script"?start:"";
  return profile(label,3000,pkg.scripts?.build?manager+" run build":"No build script",start,web||["Next.js","Nuxt","SvelteKit"].includes(framework),warning);
}
