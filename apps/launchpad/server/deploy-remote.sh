#!/usr/bin/env bash
set -Eeuo pipefail

app=$1
environment=$2
domain=$3
host_port=$4
app_port=$5
repository=$6
commit=$7
operation=${12:-deploy}
restore_source=${LAUNCHPAD_RESTORE_DIR:-}
requested=${13:-1}
tls_email=${8:-}
postgres=${9:-0}
redis=${10:-0}
prisma=${11:-0}
project="$app-$environment"
health_path=${LAUNCHPAD_HEALTH_PATH:-/health}
directory="/opt/apps/$app/$environment"
active="$directory/compose.yml"
pending="$directory/.pending"

if [[ ! $app =~ ^[a-z0-9][a-z0-9-]{0,39}$ ||
      ! $environment =~ ^(production|development)$ ||
      ! $domain =~ ^[a-z0-9][a-z0-9.-]+$ ||
      ! $host_port =~ ^[0-9]{1,5}$ || ! $app_port =~ ^[0-9]{1,5}$ ||
      ! $repository =~ ^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$ ||
      ! $commit =~ ^[0-9a-f]{40}$ ||
      ! $postgres =~ ^[01]$ || ! $redis =~ ^[01]$ || ! $prisma =~ ^[01]$ || ! $operation =~ ^(deploy|scale|restore|routes|build-check|lifecycle)$ || ! $requested =~ ^[1-8]$ ]]; then
  echo "Invalid deployment settings." >&2
  exit 1
fi

for prerequisite in flock ss systemctl; do
  command -v "$prerequisite" >/dev/null || { echo "Required system command missing: $prerequisite" >&2; exit 1; }
done

exec 9>/run/lock/vps-launchpad.lock
flock -n 9 || { echo "Another Launchpad deployment is running. Retry after it finishes." >&2; exit 1; }
[[ $operation == restore || $operation == lifecycle || ! -f /usr/local/lib/vps-launchpad/blocked-targets/$project ]] ||
  { echo "This environment is archived or deleted." >&2; exit 1; }

work=$(mktemp -d)
image="$project:$commit-${work##*.}"
transaction=0
summary=${LAUNCHPAD_DEPLOY_SUMMARY:-0}
phase='VPS prerequisites'
route_upstreams=()

# __LAUNCHPAD_SERVER_HELPERS__
# __LAUNCHPAD_PORT_CHECK__
# __LAUNCHPAD_ENV_SOURCE__
# __LAUNCHPAD_SERVICE_HELPERS__
# __LAUNCHPAD_REPLICA_HELPERS__
# __LAUNCHPAD_RESTORE_HELPERS__

if [[ $operation == lifecycle ]]; then
  [[ ${LAUNCHPAD_WEB_ROUTES:-} == 1 ]] || exit 1
  # __LAUNCHPAD_DASHBOARD_LIFECYCLE__
  exit 1
fi

compose() {
  local compose_file=$1
  shift
  docker compose --project-name "$project" -f "$compose_file" "$@"
}

stage_recovery() {
  mkdir -- "$work/transaction"
  cp -- "$directory/.launchpad-owner" "$work/transaction/previous.owner"
  printf '%s\n' "$config" > "$work/transaction/proxy"
  if [[ -f $active ]]; then cp -- "$active" "$work/transaction/previous.yml"; fi
  if [[ -f $site ]]; then cp -- "$site" "$work/transaction/previous.caddy"; fi
}

publish_compose() {
  local staging
  staging=$(mktemp -d "$directory/.pending.XXXXXX")
  cp -a -- "$work/transaction/." "$staging/"
  mv -T -- "$staging" "$pending"
  transaction=1
  install -m 0600 "$work/compose.yml" "$directory/compose.next"
  mv -fT -- "$directory/compose.next" "$active"
}

clear_pending() {
  local finished
  finished=$(mktemp -d "$directory/.completed.XXXXXX") &&
    mv -T -- "$pending" "$finished" &&
    rm -rf -- "$finished"
}

rollback() {
  local route_removed=0
  local domain=$domain
  if [[ -f $pending/previous.owner ]]; then
    domain=$(sed -n '2p' "$pending/previous.owner")
    install -m 0644 -- "$pending/previous.owner" "$directory/.owner.restore" &&
      mv -fT -- "$directory/.owner.restore" "$directory/.launchpad-owner" || return 1
  fi
  echo "Recovering the previous state for $project."
  if [[ -f $pending/previous.yml ]]; then
    install -m 0600 -- "$pending/previous.yml" "$directory/compose.restore" &&
      mv -f -- "$directory/compose.restore" "$active" || return 1
    if [[ -f $pending/handoff ]]; then
      # Do not retire the candidate until the old upstream and route are restored.
      compose "$active" up -d --no-deps app && health_on_port "$host_port" || return 1
    else
      compose "$active" up -d --remove-orphans || return 1
    fi
  elif [[ -f $active ]]; then
    compose "$active" down --remove-orphans && rm -f -- "$active" || return 1
  fi
  if [[ -f $pending/previous.caddy ]]; then
    cp -- "$pending/previous.caddy" "$site" || return 1
  elif [[ -f $site ]]; then
    rm -f -- "$site" || return 1
    route_removed=1
  fi
  if [[ -f $pending/previous.caddy || -f $pending/proxy-touched || $route_removed == 1 ]]; then
    write_proxy_config || { echo "Rollback failed while validating or reloading the proxy." >&2; return 1; }
  fi
  if [[ -f $pending/handoff ]]; then
    compose "$active" up -d --no-recreate --remove-orphans || return 1
  fi
  clear_pending || return 1
}

log_startup_failure() {
  local index
  local -a services=()
  for index in "${!replica_ports[@]}"; do
    services+=("$(replica_name "$index")")
  done
  echo "Application container state before rollback:"
  timeout 5s docker compose --project-name "$project" -f "$active" ps --all \
    --format 'table {{.Service}}\t{{.State}}\t{{.ExitCode}}' "${services[@]}" || true
  echo "Application startup logs before rollback (up to 100 lines per container):"
  timeout 5s docker compose --project-name "$project" -f "$active" logs --no-color --timestamps \
    --since "$startup_started" --tail 100 "${services[@]}" || true
}

cleanup() {
  status=$?
  if (( status != 0 && status != 42 && status != 43 )); then
    if [[ $summary == 1 ]]; then
      printf 'Deployment failed during %s (exit %s). Someone with Logs access can read the VPS deployment log.\n' "$phase" "$status" >&3
    fi
    printf '[%s] Deployment failed during %s (exit %s).\n' "$(date -u +%FT%TZ)" "$phase" "$status" >&2
    if [[ $phase == "application startup and health check" && -n ${startup_started:-} ]]; then
      log_startup_failure
    fi
  fi
  if (( status != 0 && transaction )) && [[ -d $pending ]]; then
    if rollback; then
      echo "Rollback completed."
    else
      echo "Rollback incomplete. The next deployment will retry recovery."
    fi
  fi
  rm -rf -- "$work"
}
if [[ $summary == 1 ]]; then
  exec 3>&1 > "$work/prerequisites.log" 2>&1
fi
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ $operation == build-check ]]; then
  [[ ! -L "/opt/apps/$app" && ! -L $directory && ! -e $pending ]] || exit 1
  if [[ -e $directory ]]; then
    owner="$directory/.launchpad-owner"
    [[ -f $owner && ! -L $owner && $(head -n 3 "$owner") == "$(printf '%s\n' "$repository" "$domain" "$host_port")" ]] || exit 1
  fi
else
echo "Checking VPS software and HTTPS routing."
if [[ $operation == scale || $operation == routes ]]; then
  proxy_existing_only=1
  [[ -f $active && ! -L $active && -f $directory/.launchpad-owner ]] ||
    { echo "Deploy this environment once before scaling." >&2; exit 1; }
  docker info >/dev/null
else
  prepare_docker
fi
if [[ $domain == "$project.internal.invalid" ]]; then
  [[ $operation == deploy ]] || { echo "Internal projects support single-instance deploys only."; exit 1; }
  if [[ -f $directory/.launchpad-owner && $(sed -n '2p' "$directory/.launchpad-owner") != "$domain" ]]; then
    echo "Remove existing public routes before converting a public deployment to internal."
    exit 1
  fi
  proxy_kind=internal
  proxy_network=''
  config=internal
  site_dir="$work"
  site="$work/no-public-route"
  health_path=/
else
  prepare_proxy
  if [[ ${LAUNCHPAD_WEB_ROUTES:-} == 1 ]]; then
    www_alias=''
    [[ -z ${LAUNCHPAD_ALIASES:-} || $proxy_kind == caddy ]] || exit 1
  fi
fi

# Only re-render the existing app's proxy fragment. Never run compose up here.
if [[ $operation == routes ]]; then
  owner="$directory/.launchpad-owner"
  [[ $proxy_kind == caddy && ! -L $directory && -f $owner && ! -L $owner &&
     ! -e $pending && ! -L $site && $(head -n 1 "$owner") == "$repository" &&
     $(sed -n '3p' "$owner") == "$host_port" && ${LAUNCHPAD_WEB_ROUTES:-} == 1 ]] || exit 1
  read_replica_ports "$active"
  [[ ${replica_ports[0]} == "$host_port" ]] || exit 1
  grep -Fq "\"127.0.0.1:$host_port:$app_port\"" "$active" || exit 1
  old_domain=$(sed -n '2p' "$owner")
  if [[ $old_domain == "$project.internal.invalid" ]]; then
    [[ ! -e $site ]] || exit 1
  else
    [[ -f $site && $(head -c "${#old_domain}" "$site") == "$old_domain" ]] || exit 1
    cp -p "$site" "$work/original"
  fi
  install -d -m 0755 -- "$site_dir"
  if [[ ${LAUNCHPAD_RETIRE:-} == 1 ]]; then
    [[ $app =~ -pr[0-9]{1,8}-[a-f0-9]{8}$ && $domain == "$app.deploy.dimarak.com" &&
       $old_domain == "$domain" && $(head -n 1 "$site") == "$domain {" ]] || exit 1
    rm -- "$site"
    if write_proxy_config && docker compose -p "$project" -f "$active" stop; then exit 0; fi
    cp -p "$work/original" "$site"
    write_proxy_config || true
    exit 1
  fi
  connected=''
  if [[ -n $proxy_network && $old_domain == "$project.internal.invalid" ]]; then
    connected=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=app)
    [[ $connected =~ ^[0-9a-f]{12}$ ]] || exit 1
    docker network connect --alias "$project" "$proxy_network" "$connected"
  fi
  printf '%s\n' "$repository" "$domain" "$host_port" > "$work/owner"
  if route_replicas && install -m 0644 "$work/owner" "$directory/.owner.next" && mv -fT "$directory/.owner.next" "$owner"; then
    exit 0
  fi
  if [[ -e $work/original ]]; then cp -p "$work/original" "$site"; else rm -f -- "$site"; fi
  write_proxy_config || true
  if [[ -n $connected ]]; then docker network disconnect "$proxy_network" "$connected" || true; fi
  exit 1
fi
if [[ $operation == restore ]]; then
  phase='restore preflight'
  restore_preflight
fi

install -d -m 0755 -- "$(dirname "$directory")" "$site_dir"
printf '%s\n' "$repository" "$domain" "$host_port" > "$work/owner"
if [[ -e $directory || -L $directory ]]; then
  if [[ -L $directory || ! -f $directory/.launchpad-owner || -L $directory/.launchpad-owner ]]; then
    echo "Existing deployment is outside saved-plan management: $directory." >&2
    exit 1
  fi
  if [[ $(head -n 1 "$directory/.launchpad-owner") != "$repository" ]]; then
    echo "The saved repository differs from the registered deployment." >&2
    exit 1
  fi
else
  if [[ -e $site || -L $site ]] || [[ -n $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]]; then
    echo "The Caddy site or Docker project is already in use." >&2
    exit 1
  fi
  owner_staging=$(mktemp -d "$(dirname "$directory")/.launchpad.XXXXXX")
  install -m 0644 "$work/owner" "$owner_staging/.launchpad-owner"
  mv -T -- "$owner_staging" "$directory"
fi
if [[ $operation == restore ]]; then
  copy_restore_env
fi

log="$directory/${operation}.log"
[[ ! -L $log ]] || { echo "Invalid deployment log path." >&2; exit 1; }
if [[ -f $log ]]; then mv -fT -- "$log" "$directory/${operation}.previous.log"; fi
install -m 0600 /dev/null "$log"
if [[ $summary == 1 ]]; then
  cat -- "$work/prerequisites.log" > "$log"
  exec >> "$log" 2>&1
else
  exec > >(tee -a -- "$log" 9>&-) 2>&1
fi
if [[ $operation == scale ]]; then
  printf '[%s] Scaling %s to %s replica(s)\n' "$(date -u +%FT%TZ)" "$project" "$requested"
else
  printf '[%s] Deploying %s at %s\n' "$(date -u +%FT%TZ)" "$project" "$commit"
fi

phase='interrupted deployment recovery'
if [[ -d $pending ]]; then
  if [[ -f $pending/proxy ]] && [[ $(cat "$pending/proxy") != "$config" ]]; then
    echo "The VPS proxy changed since the unfinished deployment. Restore the original proxy configuration before retrying." >&2
    exit 1
  fi
  rollback
fi
if check_vps_port "$host_port"; then
  :
elif [[ $? == 1 ]]; then
  echo "VPS port $host_port is already in use. Choose another port in Launchpad." >&2
  exit 43
else
  echo "Could not check VPS port $host_port." >&2
  exit 1
fi

read_replica_ports "$active"
old_ports=("${replica_ports[@]}")
if [[ ${LAUNCHPAD_HANDOFF:-0} == 1 ]]; then
  [[ $operation == deploy && $proxy_kind != internal && -f $site && -f $active &&
     ${#old_ports[@]} == 1 && ${old_ports[0]} == "$host_port" &&
     $(sed -n '2p' "$directory/.launchpad-owner") == "$domain" &&
     -z ${LAUNCHPAD_PRIVATE_NETWORK:-} && $prisma == 0 ]] &&
     grep -Fq "127.0.0.1:$host_port:$app_port" "$active" &&
     { [[ $proxy_kind != nginx ]] || [[ -s $nginx_cert/fullchain.pem && -s $nginx_cert/privkey.pem ]]; } ||
     { echo 'VPS_STAGE Handoff unavailable'; exit 1; }
  health_on_port "$host_port"
fi
if [[ $operation == scale ]]; then
  phase='replica scaling'
  [[ -f $site && ! -L $site && $(sed -n '2p' "$directory/.launchpad-owner") == "$domain" &&
     ${old_ports[0]} == "$host_port" ]] || { echo "Deploy your current domain and port settings before scaling." >&2; exit 1; }
  [[ ${LAUNCHPAD_PREVIOUS_REPLICAS:-} == "${#old_ports[@]}" ]] ||
    { echo "The replica count changed. Refresh the scale menu and retry." >&2; exit 1; }
  if (( requested == ${#old_ports[@]} )); then
    echo "Already running with $requested configured replica(s)."
    exit 0
  fi
  if [[ -n $proxy_network ]]; then
    grep -Fxq "$(printf '    name: "%s"' "$proxy_network")" "$active" ||
      { echo "Deploy once with the current proxy network before scaling." >&2; exit 1; }
  fi
  replica_ports=("${old_ports[@]:0:requested}")
  allocate_replicas "$requested"
  install -d -m 0755 /usr/local/lib/vps-launchpad/scaled-targets
  touch "/usr/local/lib/vps-launchpad/scaled-targets/$project"
  stage_recovery
  render_replicas "$active" "$work/compose.yml"
  compose "$work/compose.yml" config --quiet
  publish_compose
  for index in "${!replica_ports[@]}"; do
    if (( index >= ${#old_ports[@]} )); then
      compose "$active" up -d --no-deps "$(replica_name "$index")"
    fi
    health_on_port "${replica_ports[$index]}"
  done
  touch "$pending/proxy-touched"
  route_replicas
  for ((index=requested; index < ${#old_ports[@]}; index++)); do
    compose "$pending/previous.yml" rm --stop --force "$(replica_name "$index")"
  done
  clear_pending
  transaction=0
  echo "Configured $requested healthy replica(s)."
  exit 0
fi

fi # end deployment-only preparation

echo 'VPS_STAGE Preparing source'
phase='source extraction and image build'
build_user=${LAUNCHPAD_BUILD_USER:-launchpad-deploy}
[[ $build_user == launchpad-deploy || $build_user == dimarak-build ]] || { echo "Invalid build user." >&2; exit 1; }
chmod 0711 "$work"
install -d -o "$build_user" -m 0700 "$work/source"
(
  # Keep the private umask elsewhere without stripping access for image users.
  umask 022
  runuser -u "$build_user" -- tar -xzf - -C "$work/source" \
    --strip-components=1 --no-same-owner --no-same-permissions
)
cd "$work/source"
if [[ -n ${LAUNCHPAD_SOURCE_ROOT:-} ]]; then
  IFS=/ read -ra parts <<< "$LAUNCHPAD_SOURCE_ROOT"
  for part in "${parts[@]}"; do
    [[ $part =~ ^[a-zA-Z0-9_@-][a-zA-Z0-9_@.-]*$ && -d $part && ! -L $part ]] || exit 1
    cd -- "./$part"
  done
fi
if [[ -n ${LAUNCHPAD_BUILD_SCRIPT:-} ]]; then
  [[ ! -e Dockerfile && $LAUNCHPAD_BUILD_SCRIPT =~ ^[A-Za-z0-9_][A-Za-z0-9_:.-]{0,79}$ ]] || exit 1
fi
check_cancelled() {
  if [[ -n ${LAUNCHPAD_CANCEL_FILE:-} && -f $LAUNCHPAD_CANCEL_FILE ]]; then exit 87; fi
}
check_cancelled
for file in Dockerfile Dockerfile.dockerignore .dockerignore; do
  if [[ -e $file || -L $file ]]; then
    [[ -f $file && ! -L $file ]] || { echo "$file must be a regular file." >&2; exit 1; }
  fi
done

echo 'VPS_STAGE Building image'
build_options=()
build_values="$work/build.env"
install -m 0600 /dev/null "$build_values"
for source in "$directory/app.env" "$directory/build.env"; do
  if [[ -e $source || -L $source ]]; then
    [[ -f $source && ! -L $source ]] || { echo "Expected a regular environment file: $source." >&2; exit 1; }
    if [[ $source == "$directory/app.env" ]]; then
      install -m 0600 /dev/null "$work/public-env-source"
      env_records "$source" > "$work/public-env-source"
      grep -E '^NEXT_PUBLIC_[A-Za-z0-9_]*[:=]' "$work/public-env-source" >> "$build_values" || [[ $? == 1 ]]
    else
      printf '\n' >> "$build_values"
      env_records "$source" >> "$build_values"
    fi
  fi
done
if [[ -s $build_values ]]; then
  echo "Passing configured build variables through a Docker build secret."
  build_options=(--no-cache --secret "id=launchpad_build_env,src=$build_values")
fi

if [[ ! -f Dockerfile ]]; then
  echo "Detecting framework and generating the build recipe."
  cat > "$work/node-default" <<'DOCKERFILE'
FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV COREPACK_HOME=/opt/corepack COREPACK_ENABLE_AUTO_PIN=0
COPY --chown=node:node . .
RUN node -e '\
  const fs = require("node:fs"); \
  const pkg = require("./package.json"); \
  const declared = pkg.packageManager; \
  const npmLock = ["package-lock.json", "npm-shrinkwrap.json"].some(file => fs.existsSync(file)); \
  const pnpmLock = fs.existsSync("pnpm-lock.yaml"); \
  const otherLock = ["yarn.lock", "bun.lock", "bun.lockb"].some(file => fs.existsSync(file)); \
  const manager = declared ? declared.split("@")[0] : pnpmLock && !npmLock ? "pnpm" : "npm"; \
  if ((declared && !/^(npm|pnpm)@.+$/.test(declared)) || (!declared && !npmLock && !pnpmLock && otherLock)) { \
    throw new Error("Launchpad defaults support npm and pnpm. Add a Dockerfile for Yarn or Bun."); \
  } \
  fs.writeFileSync("/usr/local/share/launchpad-package-manager", manager); \
  if (!pkg.scripts?.start && !fs.existsSync("server.js")) { \
    throw new Error("Add a start script to package.json that runs your server (for example, node dist/server.js)."); \
  }'
ARG DIMARAK_SCRIPT
# Mount selected build variables for this step. Do not copy the file into the image.
RUN --mount=type=secret,id=launchpad_build_env \
    export DATABASE_URL='postgresql://build:build@127.0.0.1:5432/build' \
    && if [ -f /run/secrets/launchpad_build_env ]; then \
         while IFS= read -r entry || [ -n "$entry" ]; do \
           name=${entry%%[:=]*}; \
           case "$entry" in \
             "$name="*) export "$entry" ;; \
             "$name:"*) decoded=$(printf %s "${entry#*:}" | base64 -d && printf .) || exit 1; \
                         export "$name=${decoded%.}" ;; \
           esac; \
         done < /run/secrets/launchpad_build_env; \
       fi \
    && manager=$(cat /usr/local/share/launchpad-package-manager) \
    && if [ "$manager" = pnpm ]; then \
         corepack enable pnpm \
         && if node -e 'process.exit(require("./package.json").packageManager ? 0 : 1)'; then \
              corepack install; \
            else \
              corepack install --global pnpm@10; \
            fi \
         && chown -R node:node "$COREPACK_HOME" \
         && if [ -f pnpm-lock.yaml ]; then \
              pnpm install --frozen-lockfile --prod=false; \
            else \
              pnpm install --no-frozen-lockfile --prod=false; \
            fi; \
       elif [ -f package-lock.json ] || [ -f npm-shrinkwrap.json ]; then \
         npm ci --include=dev; \
       else \
         npm install --include=dev; \
       fi \
    && if node -e 'process.exit(require("./package.json").scripts?.["prisma:generate"] ? 0 : 1)'; then \
         "$manager" run prisma:generate; \
       elif [ -x ./node_modules/.bin/prisma ]; then \
         ./node_modules/.bin/prisma generate; \
       fi \
    && if [ -n "$DIMARAK_SCRIPT" ]; then "$manager" run "$DIMARAK_SCRIPT"; else "$manager" run --if-present build; fi
# Next.js writes optimized images at runtime. Keep the build itself read-only.
RUN if [ -d .next ] && [ -f .next/BUILD_ID ]; then \
      test ! -L .next && test ! -L .next/cache \
      && mkdir -p .next/cache && chown -R node:node .next/cache; \
    fi
ENV NODE_ENV=production
USER node
RUN if [ -f .next/BUILD_ID ]; then test -w .next/cache && test -x .next/cache; fi
RUN node -e 'require("node:fs").accessSync("package.json", require("node:fs").constants.R_OK)'
CMD ["sh", "-c", "manager=$(cat /usr/local/share/launchpad-package-manager) && if [ \"$manager\" = pnpm ] && node -e 'process.exit(require(\"./package.json\").scripts?.start ? 1 : 0)'; then exec node server.js; else exec \"$manager\" start; fi"]
DOCKERFILE
  # Parse manifests with the unprivileged build account, never as root.
  generator=$(cat <<'BUILDER'
# __LAUNCHPAD_AUTOMATIC_BUILD__
BUILDER
)
  runuser -u "$build_user" -- python3 -I -B -c "$generator" < "$work/node-default" > "$work/Dockerfile"
  # Dockerfile-specific ignore rules apply even when the project supplies .dockerignore.
  if [[ -f .dockerignore ]]; then cp -- .dockerignore "$work/Dockerfile.dockerignore"; fi
  printf '%s\n' '' 'node_modules' '**/node_modules' '.git' '**/.git' '.venv' '**/.venv' '.ssh' '**/.ssh' '.npmrc' '**/.npmrc' '*.pem' '**/*.pem' \
    '.env' '.env.*' '**/.env' '**/.env.*' >> "$work/Dockerfile.dockerignore"
  build_options+=(--build-arg "DIMARAK_SCRIPT=${LAUNCHPAD_BUILD_SCRIPT:-}")
  DOCKER_BUILDKIT=1 docker build "${build_options[@]}" -f "$work/Dockerfile" -t "$image" .
else
  DOCKER_BUILDKIT=1 docker build "${build_options[@]}" -t "$image" .
fi


if [[ $operation == build-check ]]; then
  docker image rm --no-prune "$image" >/dev/null
  exit 0
fi

check_cancelled
phase='Compose configuration'
stage_recovery
install -m 0600 /dev/null "$work/compose.yml"
cat > "$work/compose.yml" <<COMPOSE
services:
  app:
    image: $image
    restart: unless-stopped
    environment:
      NODE_ENV: production
      PORT: "$app_port"
    ports:
      - "127.0.0.1:$host_port:$app_port"
COMPOSE
if [[ ${LAUNCHPAD_CPU:-0} =~ ^[1-9][0-9]?$ ]]; then printf '    cpus: "%s"\n' "$LAUNCHPAD_CPU" >> "$work/compose.yml"; fi
if [[ ${LAUNCHPAD_MEMORY:-0} =~ ^[1-9][0-9]{2,4}$ ]]; then printf '    mem_limit: "%sm"\n' "$LAUNCHPAD_MEMORY" >> "$work/compose.yml"; fi
stage_app_env
private_net=${LAUNCHPAD_PRIVATE_NETWORK:-}
if [[ -n $private_net ]]; then
  [[ $private_net =~ ^pad-private-[0-9a-f]{16}-[a-z][a-z0-9-]{0,23}$ ]] || exit 1
  if ! docker network inspect "$private_net" >/dev/null 2>&1; then
    docker network create --internal --driver bridge --label dimarak.private="$private_net" "$private_net" >/dev/null
  fi
  [[ $(docker network inspect --format '{{.Internal}} {{index .Labels "dimarak.private"}}' "$private_net") == "true $private_net" ]] || exit 1
fi
db_name=${LAUNCHPAD_DB_NAME:-}
if [[ -n $db_name ]]; then
  [[ $db_name =~ ^[a-z][a-z0-9-]{0,23}$ && -f $LAUNCHPAD_DB_ENV && ! -L $LAUNCHPAD_DB_ENV ]] || exit 1
  key=$(cut -d= -f1 "$LAUNCHPAD_DB_ENV")
  [[ $key == DATABASE_URL || $key == REDIS_URL ]] || exit 1
  if [[ -n $release_env ]] && grep -Eq "^${key}[:=]" "$release_env"; then
    echo "Remove the conflicting $key or detach the managed database." >&2
    rm -f -- "$release_env"
    exit 1
  fi
  if [[ -z $release_env ]]; then release_env=$(mktemp "$directory/.app-release.XXXXXX.env"); fi
  cat "$LAUNCHPAD_DB_ENV" >> "$release_env"
fi
cache_name=${LAUNCHPAD_CACHE_NAME:-}
if [[ -n $cache_name ]]; then
  [[ $cache_name =~ ^[a-z][a-z0-9-]{0,23}$ && -f $LAUNCHPAD_CACHE_ENV && ! -L $LAUNCHPAD_CACHE_ENV && $redis == 0 ]] || exit 1
  [[ $(cut -d= -f1 "$LAUNCHPAD_CACHE_ENV") == REDIS_URL ]] || exit 1
  if [[ -n $release_env ]] && grep -Eq '^REDIS_URL[:=]' "$release_env"; then
    echo "Remove the conflicting REDIS_URL or detach Redis." >&2
    rm -f -- "$release_env"
    exit 1
  fi
  if [[ -z $release_env ]]; then release_env=$(mktemp "$directory/.app-release.XXXXXX.env"); fi
  cat "$LAUNCHPAD_CACHE_ENV" >> "$release_env"
fi
if [[ -n $release_env ]]; then
  prepare_multiline_env "$release_env" "$work/compose.yml"
  cat >> "$work/compose.yml" <<COMPOSE
    env_file:
      - path: "$release_env"
        format: raw
COMPOSE
fi
if (( postgres || redis )); then
  printf '    depends_on:\n' >> "$work/compose.yml"
  if (( postgres )); then printf '      db:\n        condition: service_healthy\n' >> "$work/compose.yml"; fi
  if (( redis )); then printf '      redis:\n        condition: service_healthy\n' >> "$work/compose.yml"; fi
fi
if [[ -n $proxy_network || -n $db_name || -n $cache_name || -n $private_net ]]; then
  printf '    networks:\n      default: {}\n' >> "$work/compose.yml"
  if [[ -n $private_net ]]; then printf '      private_apps:\n        aliases: ["%s"]\n' "$project" >> "$work/compose.yml"; fi
  if [[ -n $cache_name ]]; then printf '      managed_cache: {}\n' >> "$work/compose.yml"; fi
  if [[ -n $db_name ]]; then printf '      managed_db: {}\n' >> "$work/compose.yml"; fi
fi
if [[ -n $proxy_network ]]; then
  cat >> "$work/compose.yml" <<COMPOSE
      proxy:
        aliases:
          - $project
COMPOSE
fi
# Only generated Compose settings are used. Worker commands are container argv.
if [[ -n ${LAUNCHPAD_WORKERS:-} ]]; then
  python3 -I -B - "$work/compose.yml" <<'WORKERS'
import json, os, re, sys
from pathlib import Path
file=Path(sys.argv[1])
workers=json.loads(os.environ["LAUNCHPAD_WORKERS"])
if not isinstance(workers,list) or len(workers)>6:
    sys.exit("Invalid process count")
base=file.read_text().split("  app:\n",1)[1]
base=re.sub(r"    ports:\n      - [^\n]+\n","",base)
base=base.split("      proxy:\n")[0]
base=re.sub(r"        aliases: .*\n","",base)
base=re.sub(r"        aliases:\n          - .*\n","",base)
names=set()
with file.open("a") as target:
    for item in workers:
        name,cmd,minutes=item["name"],item["command"],item["minutes"]
        if (not re.fullmatch("[a-z][a-z0-9-]{0,23}",name) or name in names or len(cmd)>300 or
            not re.fullmatch("[A-Za-z0-9_./:@=,+-]+(?: +[A-Za-z0-9_./:@=,+-]+)*",cmd) or
            type(minutes)!=int or not 0<=minutes<=43200):
            sys.exit("Invalid worker settings")
        names.add(name)
        args=cmd.split()
        if minutes:
            args=["/bin/sh","-c",'while :; do "$$@" || echo "Scheduled run failed" >&2; sleep %d; done'%(minutes*60),"schedule",*args]
        target.write("  job-"+name+":\n"+base+"    entrypoint: "+json.dumps(args)+"\n    command: []\n")
WORKERS
fi
append_services >> "$work/compose.yml"
if [[ -n $proxy_network || -n $db_name || -n $cache_name || -n $private_net ]]; then
  printf 'networks:\n' >> "$work/compose.yml"
  if [[ -n $private_net ]]; then
    printf '  private_apps:\n    external: true\n    name: "%s"\n' "$private_net" >> "$work/compose.yml"
  fi
  if [[ -n $cache_name ]]; then
    printf '  managed_cache:\n    external: true\n    name: "pad-market-%s_default"\n' "$cache_name" >> "$work/compose.yml"
  fi
  if [[ -n $db_name ]]; then
    printf '  managed_db:\n    external: true\n    name: "pad-market-%s_default"\n' "$db_name" >> "$work/compose.yml"
  fi
fi
if [[ -n $proxy_network ]]; then
  cat >> "$work/compose.yml" <<COMPOSE
  proxy:
    external: true
    name: "$proxy_network"
COMPOSE
fi
append_volumes >> "$work/compose.yml"
replica_ports=("$host_port" "${old_ports[@]:1}")
if (( ${#replica_ports[@]} > 1 )); then
  for index in "${!replica_ports[@]}"; do
    check_vps_port "${replica_ports[$index]}" "$(replica_name "$index")" ||
      { echo "Replica port ${replica_ports[$index]} is occupied." >&2; exit 43; }
  done
  render_replicas "$work/compose.yml" "$work/compose.replicas"
  mv -T -- "$work/compose.replicas" "$work/compose.yml"
fi

if ! compose "$work/compose.yml" config --quiet >/dev/null 2>&1; then
  if [[ -n $release_env ]]; then rm -f -- "$release_env"; fi
  echo "Docker Compose rejected the generated configuration. App variables and managed services require Compose 2.30 or newer." >&2
  exit 1
fi

if check_vps_port "$host_port"; then
  :
elif [[ $? == 1 ]]; then
  echo "VPS port $host_port is already in use. Choose another port in Launchpad." >&2
  exit 43
else
  echo "Could not check VPS port $host_port." >&2
  exit 1
fi

publish_compose

echo 'VPS_STAGE Starting services'
phase='managed services and Prisma migrations'
if [[ $operation == restore && $redis == 1 ]]; then
  phase='Redis data restore'
  restore_redis
fi
start_services
if [[ $operation == restore && $postgres == 1 ]]; then
  phase='PostgreSQL data restore'
  restore_postgres
fi
startup_started=$(date -u +%FT%T.%NZ)
echo 'VPS_STAGE Checking app health'
phase='application startup and health check'
if [[ ${LAUNCHPAD_HANDOFF:-0} == 1 ]]; then
  protected_handoff
elif (( ${#replica_ports[@]} > 1 )) && [[ -f $pending/previous.caddy &&
    $(sed -n '2p' "$pending/previous.owner") == "$domain" &&
    "${old_ports[*]}" == "${replica_ports[*]}" ]] &&
    grep -Fxq "$(printf '      - "127.0.0.1:%s:%s"' "$host_port" "$app_port")" "$pending/previous.yml" &&
    { [[ $proxy_kind != nginx ]] || [[ -s $nginx_cert/fullchain.pem && -s $nginx_cert/privkey.pem ]]; }; then
  touch "$pending/proxy-touched"
  for index in "${!replica_ports[@]}"; do
    echo 'VPS_STAGE Rolling update'
    # Ensure the pool still has healthy peers before draining each replica.
    for peer in "${!replica_ports[@]}"; do
      if [[ $peer != "$index" ]]; then health_on_port "${replica_ports[$peer]}"; fi
    done
    route_replicas "$index"
    compose "$active" up -d --no-deps "$(replica_name "$index")"
    health_on_port "${replica_ports[$index]}"
    route_replicas
  done
  compose "$active" up -d --no-recreate --remove-orphans
else
  compose "$active" up -d --remove-orphans
  for port in "${replica_ports[@]}"; do health_on_port "$port"; done
fi

if [[ -n ${LAUNCHPAD_WORKERS:-} ]]; then
  mapfile -t jobs < <(sed -n 's/^  \(job-[a-z0-9-]*\):$/\1/p' "$active")
  (( ${#jobs[@]} > 0 ))
  compose "$active" up -d --no-deps "${jobs[@]}"
  for job in "${jobs[@]}"; do
    [[ -n $(compose "$active" ps --status running -q "$job") ]] || exit 1
  done
fi
if [[ $proxy_kind != internal ]]; then
echo 'VPS_STAGE Updating HTTPS'
phase='proxy routing and TLS'
touch "$pending/proxy-touched"
if [[ $proxy_kind == nginx ]]; then
  route_upstreams=()
  for index in "${!replica_ports[@]}"; do route_upstreams+=("$(replica_upstream "$index")"); done
  finish_nginx_site
else
  route_replicas
fi
fi

# The route is ready. Commit its hostname before clearing the rollback journal.
install -m 0644 "$work/owner" "$directory/.owner.next"
mv -fT -- "$directory/.owner.next" "$directory/.launchpad-owner"
rm -f -- "$directory/.route-retired"
# Rename before deleting so a terminated cleanup cannot leave half a backup.
clear_pending
transaction=0
for old_env in "$directory"/.app-release.*.env; do
  if [[ -f $old_env && $old_env != "$release_env" ]]; then rm -f -- "$old_env"; fi
done
if [[ $proxy_kind == internal ]]; then
  printf 'Deployed %s (%s) on 127.0.0.1:%s only\n' "$project" "$commit" "$host_port"
  exit 0
fi
printf 'Deployed %s (%s) at https://%s\n' "$project" "$commit" "$domain"
