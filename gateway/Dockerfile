# Der gateway: nginx mit unserer Konfiguration und der fertigen Seite.
#
# Der Build-Kontext ist das Projekt-Wurzelverzeichnis, weil die Seite in
# web-ui/ liegt und die Konfiguration in gateway/. Gebaut werden muss nichts:
# Die Seite ist schlichtes HTML, CSS und JavaScript. Kopiert wird nur, was der
# Browser braucht, keine Tests und keine node_modules.
FROM nginx:1.27-alpine

COPY gateway/nginx.conf /etc/nginx/conf.d/default.conf
COPY web-ui/index.html /usr/share/nginx/html/index.html
COPY web-ui/css /usr/share/nginx/html/css
COPY web-ui/js /usr/share/nginx/html/js

# EXPOSE dokumentiert den Port nur. Veröffentlicht wird er in
# docker-compose.yml, als einziger Port des ganzen Systems.
EXPOSE 8080
