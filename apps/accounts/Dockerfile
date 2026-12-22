FROM quay.io/keycloak/keycloak:26.8.3
COPY --chown=1000:0 themes/dimarak /opt/keycloak/themes/dimarak
COPY --chown=1000:0 dimarak-realm.json start-accounts.sh check-login.sh /opt/keycloak/dimarak/
RUN mkdir -p /opt/keycloak/data/import && test -r /opt/keycloak/themes/dimarak/login/theme.properties
ENTRYPOINT ["/bin/bash", "/opt/keycloak/dimarak/start-accounts.sh"]
