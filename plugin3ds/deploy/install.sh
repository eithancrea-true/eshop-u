#!/bin/bash
# eShop-U's 3DS server on a machine on the internet (Ubuntu 24.04 or newer). As root:
#   ./install.sh eshopu.duckdns.org        (or the machine's public IP address)
# Your own server, with its own accounts and without the global store's news and programs:
#   OWN=1 ./install.sh store.example.com     (STORE=http://nshop-u.com too, to add the global ones)
# Again with a newer package: updates it; the consoles' data and the certificate stay.
# WEB=80 ./install.sh ...  also answers a website's Theme Shop page there, without TLS (it needs a Theme Plaza key).
# BEHIND=8444 ./install.sh ...  listens only inside the machine: a web server on port 443 passes the consoles on
# (nginx: stream, proxy_protocol), so a website can live on the same machine.
# ALSO=old.example.com ./install.sh new.example.com   the server moved: consoles that still use the old address go on working.
# The 3DS speaks TLS 1.1 at most, so it needs a port 443 without Cloudflare or another front that opens its TLS.
set -euo pipefail
host="${1:-}"
[[ "$host" =~ ^[A-Za-z0-9.-]{4,25}$ ]] || { echo "usage: $0 <name or IP address, 25 characters at most>"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run it as root (sudo)."; exit 1; }
if [ "${OWN:-}" = 1 ]; then role=""; ACCOUNTS="${ACCOUNTS:-}"; STORE="${STORE:-}"; else role="--global"; fi
for h in ${ALSO:-}; do [[ "$h" =~ ^[A-Za-z0-9.-]{4,25}$ ]] || { echo "bad address in ALSO"; exit 1; }; role="$role --also $h"; done
STORE="${STORE-http://nshop-u.com}"         # the published store: its news and 3DS programs
SHARE=/var/lib/eshopu-public                     # the same, when the owner's panel runs on this machine
ACCOUNTS="${ACCOUNTS-https://api.nshop-u.com}"
APP=/opt/eshop-u-3ds; DATA=/var/lib/eshop-u-3ds
if [ -e "$SHARE/catalog.json" ]; then stores="--store $SHARE"; else stores="${STORE:+--store $STORE }--store $APP/store"; fi
here="$(cd "$(dirname "$0")" && pwd)"

apt-get update -q && apt-get install -y -q python3 python3-pil openssl curl fonts-dejavu-core fonts-dejavu-extra
id eshopu >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin eshopu
install -d -m 750 -o eshopu -g eshopu "$DATA"
systemctl stop eshop-u-3ds 2>/dev/null || true
mkdir -p "$APP" && rm -rf "$APP/plugin3ds" "$APP/server" "$APP/store"
cp -a "$here/plugin3ds" "$here/server" "$here/store" "$APP/"
chown -R root:root "$APP"; chown -R eshopu:eshopu "$APP/plugin3ds/tools/themes"    # it keeps packed themes there
names="$host${ALSO:+ $ALSO}"
if [ "$(cat "$DATA/host" 2>/dev/null)" != "$names" ] || [ ! -e "$DATA/cert/key.pem" ]; then
    rm -rf "$DATA/cert.new"        # with another name the key stays the same
    KEY="$([ ! -e "$DATA/cert/key.pem" ] || echo "$DATA/cert/key.pem")" "$APP/plugin3ds/tools/make_cert.sh" "$host" "$DATA/cert.new" ${ALSO:-}
    rm -rf "$DATA/cert"; mv "$DATA/cert.new" "$DATA/cert"
    echo "$names" > "$DATA/host"; chown -R eshopu:eshopu "$DATA"; chmod 600 "$DATA/cert/key.pem"
fi

cat > /etc/systemd/system/eshop-u-3ds.service <<UNIT
[Unit]
Description=eShop-U 3DS server (eShop, Theme Shop, Badge Arcade)
After=network-online.target
Wants=network-online.target

[Service]
User=eshopu
Environment=ESHOPU_DATA=$DATA/data.json ESHOPU_LOG= PYTHONDONTWRITEBYTECODE=1
ExecStart=/usr/bin/python3 -u $APP/plugin3ds/tools/dev_server.py $role --host $host --port 443 --cert $DATA/cert --accounts "$ACCOUNTS" $stores${WEB:+ --web $WEB}${BEHIND:+ --behind $BEHIND}
Restart=always
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged @resources
RemoveIPC=yes
UMask=0077
ReadWritePaths=$DATA $APP/plugin3ds/tools/themes
MemoryMax=700M
TasksMax=256

[Install]
WantedBy=multi-user.target
UNIT
chmod 700 "$DATA"; [ ! -e "$DATA/data.json" ] || chmod 600 "$DATA/data.json"
# The logs say what the consoles asked for (addresses cut, no names): two weeks are enough.
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nMaxRetentionSec=14day\nSystemMaxUse=300M\n' > /etc/systemd/journald.conf.d/eshop-u.conf
systemctl restart systemd-journald
# A copy of the consoles' data and the certificate every day, kept for two weeks (only root can read them).
cat > /usr/local/sbin/eshop-u-3ds-backup <<BACKUP
#!/bin/bash
set -euo pipefail
umask 077
to=/var/backups/eshop-u-3ds; mkdir -p "\$to"
file="\$to/\$(date +%F).tar.gz"
tar czf "\$file.tmp" -C "$(dirname "$DATA")" --exclude='*.tmp' "$(basename "$DATA")"
tar tzf "\$file.tmp" >/dev/null && mv "\$file.tmp" "\$file"
find "\$to" -name '*.tar.gz' -mtime +14 -delete
BACKUP
chmod 700 /usr/local/sbin/eshop-u-3ds-backup
printf '[Unit]\nDescription=Copy of the eShop-U 3DS server data\n[Service]\nType=oneshot\nExecStart=/usr/local/sbin/eshop-u-3ds-backup\n' > /etc/systemd/system/eshop-u-3ds-backup.service
printf '[Unit]\nDescription=Daily copy of the eShop-U 3DS server data\n[Timer]\nOnCalendar=daily\nRandomizedDelaySec=30m\nPersistent=true\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/eshop-u-3ds-backup.timer
# Oracle's images close everything but SSH in the machine itself (besides the network's own rules).
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 443/tcp
elif command -v iptables >/dev/null && iptables -S INPUT | grep -qE "REJECT|DROP"; then
    iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport 443 -j ACCEPT
    command -v netfilter-persistent >/dev/null && netfilter-persistent save || true
fi
systemctl daemon-reload && systemctl enable -q --now eshop-u-3ds
systemctl enable -q --now eshop-u-3ds-backup.timer
for i in $(seq 20); do
    sleep 1
    if curl -sk -m 5 "https://127.0.0.1/eshopu/plugin3ds/version" | grep -q '"ok":1'; then echo "eShop-U 3DS server running: https://$host"; exit 0; fi
done
journalctl -u eshop-u-3ds -n 30 --no-pager; exit 1
