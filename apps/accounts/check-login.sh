#!/bin/bash
# Check the actual login template, including the theme's parent templates.
set -eu
path='/realms/dimarak/protocol/openid-connect/auth?client_id=dimarak-console&redirect_uri=https%3A%2F%2Fapps.dimarak.com%2Fapi%2Fauth%2Foidc%2Fcallback&response_type=code&scope=openid&code_challenge_method=S256&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
exec 3<>/dev/tcp/127.0.0.1/8080
printf 'GET %s HTTP/1.1\r\nHost: accounts.dimarak.com\r\nX-Forwarded-Proto: https\r\nX-Forwarded-Port: 443\r\nConnection: close\r\n\r\n' "$path" >&3
IFS= read -r status <&3
[[ $status == *' 200 '* ]] || exit 1
response=''
while IFS= read -r line || [[ -n $line ]]; do response+="$line"; done <&3
[[ $response == *'id="kc-form-login"'* ]]
for provider in google github; do
  if [[ ,${OIDC_SOCIAL_PROVIDERS:-}, == *",$provider,"* ]]; then
    [[ $response == *"/broker/$provider/"* ]] || exit 1
  fi
done
