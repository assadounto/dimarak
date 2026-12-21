FROM quay.io/keycloak/keycloak:26.8.3
COPY infra/themes/dimarak /opt/keycloak/themes/dimarak
COPY deploy/dimarak-realm.json /opt/keycloak/data/import/dimarak-realm.json
