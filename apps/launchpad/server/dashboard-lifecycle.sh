# Called inside deploy-remote.sh with the global deployment lock held.
umask 077
trap 'rm -rf -- "$work"' EXIT
action=${LP_ACTION:?}
base=/usr/local/lib/vps-launchpad
marker="$base/blocked-targets/$project"
owner="$directory/.launchpad-owner"
[[ $action =~ ^(preview|archive|unarchive|delete)$ && ${LP_JOB:-} =~ ^[a-f0-9-]{36}$ ]]
[[ ! -L /opt/apps && ! -L /opt/apps/"$app" && ! -L $directory && ! -L $active && -f $active &&
   ! -L $owner && -f $owner && ! -e $pending && ! -L $pending && ! -L $marker &&
   ! -e $base/team-targets/$project && ! -e $base/deploy-$project ]]
[[ $(head -n 1 "$owner") == "$repository" && $(sed -n '2p' "$owner") == "$domain" &&
   $(sed -n '3p' "$owner") == "$host_port" ]]
grep -Fq "\"127.0.0.1:$host_port:$app_port\"" "$active"
# Refuse bind mounts and nested filesystems in the application tree.
if awk -v dir="$directory" '$5==dir || index($5,dir"/")==1 {found=1} END{exit !found}' /proc/self/mountinfo; then exit 1; fi
[[ $(stat -c %u "$directory") == 0 && $(stat -c %u "$active") == 0 ]]
archived=0
if [[ -e $marker ]]; then
  [[ -f $marker && $(cat "$marker") == "dashboard:$repository" ]]
  archived=1
fi
if [[ $action == unarchive ]]; then
  [[ $archived == 1 ]]
  rm -- "$marker"
  echo 'LP Restored settings. Deploy to start the application.'
  exit 0
fi
dc(){ docker compose -p "$project" -f "$active" "$@"; }
echo 'LP Verifying deployment ownership'
services=$(dc config --services)
grep -Fxq app <<< "$services"
while read -r service; do
  [[ $service =~ ^(app(_[0-9]+)?|db|redis|job-[a-z][a-z0-9-]*)$ ]]
done <<< "$services"
containers=$(docker ps -a --filter "label=com.docker.compose.project=$project" --format '{{.ID}}')
for id in $containers; do
  [[ $(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.config_files"}}' "$id") == "$active" ]]
  grep -Fxq "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}}' "$id")" <<< "$services"
done
images=()
refs=$(docker image ls --format '{{.Repository}}:{{.Tag}}' "$project")
while read -r ref; do
  if [[ $ref == "$project:"* && ${ref#*:} =~ ^[a-f0-9]{40}-[a-zA-Z0-9]+(-cache[0-9]+)?$ ]]; then
    images+=("$ref")
  fi
done <<< "$refs"
mounts=()
volumes=()
listed=$(docker volume ls --format '{{.Name}}')
for kind in pgdata redisdata; do
  volume="${project}_$kind"
  if grep -Fxq "$volume" <<< "$listed"; then
    detail=$(docker volume inspect -f '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.volume"}}|{{.Driver}}|{{len .Options}}|{{.Mountpoint}}' "$volume")
    IFS='|' read -r group label driver options mount <<< "$detail"
    [[ $group == "$project" && $label == "$kind" && $driver == local && $options == 0 &&
       $mount == /*/volumes/"$volume"/_data && -d $mount && ! -L $mount ]]
    consumers=$(docker ps -a --filter "volume=$volume" --format '{{.ID}}')
    for id in $consumers; do grep -Fxq "$id" <<< "$containers"; done
    mounts+=("$mount")
    volumes+=("$volume")
  fi
done
site=''
if [[ $domain != "$project.internal.invalid" && $archived == 0 ]]; then
  proxy_existing_only=1
  prepare_proxy
  [[ ! -L $site ]]
  if [[ -f $site ]]; then
    grep -Fwq -- "$domain" "$site"
  elif [[ -f $directory/.route-retired ]]; then
    site=''
  else
    exit 1
  fi
fi
proof=$( { sha256sum "$owner" "$active"; if [[ -n $site ]]; then sha256sum "$site"; fi
  printf '%s\n' "$archived" "$containers" "$services" "${images[@]}" "${volumes[@]}"; } | sha256sum | cut -d' ' -f1)
if [[ $action == preview ]]; then
  echo "LP_PREVIEW $proof ${archived} ${#images[@]} ${#volumes[@]} $(wc -l <<< "$services") ${volumes[*]:-}"
  exit 0
fi
[[ $proof == "${LP_PROOF:-}" ]]
if [[ $action == archive ]]; then [[ $archived == 0 ]]; fi
running=$(dc ps --status running --services)
recover(){
  trap - ERR
  if [[ -f $work/site && -n $site && ! -e $site ]]; then cp -p "$work/site" "$site"; write_proxy_config || true; fi
  if [[ -n $running ]]; then dc start $running || true; fi
  exit 1
}
trap recover ERR
if [[ -n $site ]]; then cp -p "$site" "$work/site"; fi
if [[ -n $running ]]; then
  echo 'LP Stopping project services'
  dc stop
fi
if [[ $action == delete ]]; then
  echo 'LP Creating a private recovery backup'
  backups=/var/backups/dimarak-projects
  [[ ! -L $backups ]]
  install -d -m 0700 "$backups"
  backup="$backups/$project-$LP_JOB.tar.gz"
  [[ ! -e $backup && ! -L $backup ]]
  parts=("${directory#/}")
  for mount in "${mounts[@]}"; do parts+=("${mount#/}"); done
  if [[ -n $site ]]; then parts+=("${site#/}"); fi
  printf '%s\n' "$LP_PLAN" > "$work/plan.json"
  tmp=$(mktemp "$backups/.partial.XXXXXXXX")
  if ! tar --numeric-owner --xattrs --acls -czf "$tmp" -C "$work" plan.json -C / "${parts[@]}" ||
      ! tar -tzf "$tmp" >/dev/null; then
    rm -f -- "$tmp"
    recover
  fi
  mv -T "$tmp" "$backup"
  echo "LP Backup verified $backup"
fi
if [[ -n $site ]]; then
  echo 'LP Removing managed HTTPS routes'
  touch "$directory/.route-retired"
  rm -- "$site"
  write_proxy_config
fi
if [[ $action == archive ]]; then
  install -d -m 0755 "$base/blocked-targets"
  printf 'dashboard:%s\n' "$repository" > "$work/block"
  install -m 0644 "$work/block" "$marker"
  trap - ERR
  echo 'LP Archived. Files and data retained.'
  exit 0
fi
echo 'LP Removing project containers'
dc down
trap - ERR
if [[ ${LP_REMOVE_DATA:-0} == 1 && ${#volumes[@]} -gt 0 ]]; then
  echo 'LP Removing confirmed project volumes'
  docker volume rm "${volumes[@]}"
fi
if (( ${#images[@]} )); then
  echo 'LP Cleaning unused release images'
  for ref in "${images[@]}"; do
    if users=$(docker ps -aq --filter "ancestor=$ref") && [[ -z $users ]]; then
      docker image rm --no-prune "$ref" || echo 'LP A release image was retained'
    else
      echo 'LP A shared release image was retained'
    fi
  done
fi
echo 'LP Removing runtime files'
rm -rf --one-file-system -- "$directory"
if [[ $archived == 1 ]]; then rm -- "$marker"; fi
echo 'LP Environment deleted'
exit 0
