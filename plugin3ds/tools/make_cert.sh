#!/bin/bash
# Self-signed HTTPS certificate for tools/dev_server.py.
#   tools/make_cert.sh                          emulator tests (127.0.0.1) -> tools/dev-cert
#   tools/make_cert.sh 192.168.1.20 my-cert     your own server's address  -> tools/my-cert
#   tools/make_cert.sh new.example.com my-cert old.example.com   a server with an earlier address too
#   KEY=old/key.pem tools/make_cert.sh ...                       keeps that key
# key.pem is the server's private key: never share or publish it.
cd "$(dirname "$0")" || exit 1
host="${1:-127.0.0.1}"; host="${host%%:*}"; out="${2:-dev-cert}"
[ -e "$out/key.pem" ] && { echo "$out already has a certificate; delete it first to make a new one."; exit 1; }
if [[ "$host" =~ ^[0-9]+(\.[0-9]+){3}$ ]]; then
  hex=$(printf '%02x' ${host//./ })
  names="IP:$host,DNS:*.$host.nip.io,DNS:samurai-$hex.nip.io,DNS:ccif-$hex.nip.io,DNS:eou-$hex.nip.io"
else
  names="DNS:$host,DNS:*.$host"
fi
for h in "${@:3}"; do names="$names,DNS:$h,DNS:*.$h"; done
[ "$host" = 127.0.0.1 ] && names="$names,DNS:localhost"
mkdir -p "$out" && { [ -n "$KEY" ] && install -m 600 "$KEY" "$out/key.pem" || openssl genrsa -out "$out/key.pem" 2048 2>/dev/null; } \
  && MSYS_NO_PATHCONV=1 openssl req -x509 -days 3650 -key "$out/key.pem" -out "$out/cert.pem" -subj "/CN=eshop-u" -addext "subjectAltName=$names" 2>/dev/null \
  && echo "Certificate for $names in $out"
