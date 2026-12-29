#!/bin/bash
# Settings (environment):
#   HOST              the consoles' address without the port, e.g. eshopu.duckdns.org
#   SAMURAI CCIF EOU  the other names, e.g. samurai-eu.duckdns.org ccif-eu.duckdns.org eou-eu.duckdns.org
#                     (default: samurai.$HOST ...; with a port at the end those are too long for the eShop)
#   DUCKDNS_TOKEN     optional and secret: keeps those DuckDNS names pointing here
#   PUBLIC_PORT       the port the consoles see (Railway gives it in RAILWAY_TCP_PROXY_PORT)
# The TCP proxy must send to port 8443 here. DATA (/data) is the volume: accounts' play money and the certificate.
set -euo pipefail
cd "$(dirname "$0")"
DATA="${DATA:-/data}"; mkdir -p "$DATA"
port="${PUBLIC_PORT:-${RAILWAY_TCP_PROXY_PORT:-443}}"; suffix=""; [ "$port" = 443 ] || suffix=":$port"
: "${HOST:?set HOST}"
[ -e "$DATA/cert/key.pem" ] || plugin3ds/tools/make_cert.sh "$HOST" "$DATA/cert"
export ESHOPU_DATA="$DATA/data.json" ESHOPU_LOG= PYTHONDONTWRITEBYTECODE=1
if [ -n "${DUCKDNS_TOKEN:-}" ]; then python3 -u duckdns.py "$HOST" "${SAMURAI:-}" "${CCIF:-}" "${EOU:-}" & fi
unset DUCKDNS_TOKEN
exec python3 -u plugin3ds/tools/dev_server.py --global --host "$HOST$suffix" --port 8443 --cert "$DATA/cert" \
    --names "${SAMURAI:-samurai.$HOST}$suffix,${CCIF:-ccif.$HOST}$suffix,${EOU:-eou.$HOST}$suffix" \
    --accounts "${ACCOUNTS:-https://eshop-u-reviews.mirnuvikiara.workers.dev}" --store "${STORE:-http://eshop-u.surge.sh}" --store store
