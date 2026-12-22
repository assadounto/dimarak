#!/bin/bash
set -euo pipefail
umask 077
# Keep credentials out of the generated file. Keycloak expands the placeholders on import.
realm=$(< /opt/keycloak/dimarak/dimarak-realm.json)
providers=''
if [[ -n ${GOOGLE_CLIENT_ID:-} || -n ${GOOGLE_CLIENT_SECRET:-} ]]; then
  : "${GOOGLE_CLIENT_ID:?Google client ID missing}" "${GOOGLE_CLIENT_SECRET:?Google client secret missing}"
  providers='{"alias":"google","providerId":"google","displayName":"Google","enabled":true,"trustEmail":true,"storeToken":false,"firstBrokerLoginFlowAlias":"first broker login","config":{"clientId":"${GOOGLE_CLIENT_ID}","clientSecret":"${GOOGLE_CLIENT_SECRET}","syncMode":"IMPORT","defaultScope":"openid profile email","useJwksUrl":"true"}}'
fi
if [[ -n ${GITHUB_CLIENT_ID:-} || -n ${GITHUB_CLIENT_SECRET:-} ]]; then
  : "${GITHUB_CLIENT_ID:?GitHub client ID missing}" "${GITHUB_CLIENT_SECRET:?GitHub client secret missing}"
  if [[ -n $providers ]]; then providers+=','; fi
  providers+='{"alias":"github","providerId":"github","displayName":"GitHub","enabled":true,"trustEmail":false,"storeToken":false,"firstBrokerLoginFlowAlias":"first broker login","config":{"clientId":"${GITHUB_CLIENT_ID}","clientSecret":"${GITHUB_CLIENT_SECRET}","syncMode":"IMPORT","defaultScope":"user:email","githubJsonFormat":"true"}}'
fi
printf '{ "identityProviders": [%s], %s\n' "$providers" "${realm#\{}" > /opt/keycloak/data/import/dimarak-realm.json
exec /opt/keycloak/bin/kc.sh "$@"
