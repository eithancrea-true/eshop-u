"""Makes Nintendo Zone's Luma3DS patch (USA, 0004001000021B00): any Wi-Fi network, and eShop-U's server.

The app has a mode that takes any network (a flag, off): these two changes act as if it were on. The server names are
replaced by ours. The .ips has only what is written, nothing of the app's.   python make_patch.py https://HOST[:PORT] OUT.ips
"""
import sys

BASE = 0x100000
CODE = {
    0x108C4C: (0x0A000009, 0xE320F000),   # beq "Nintendo Zone networks only" -> nop: ask for any network
    0x109038: (0x1A00000C, 0xEA00000C),   # bne -> b: do not leave when the network is not a Nintendo Zone
    0x1091B4: (0x0A00000B, 0xE320F000),   # beq -> nop: a network with no shop number gets the one below
    0x109214: (0x00000000, 0x00313030),   # that number, empty in the app: "001"
    0x24E708: (0x0A000017, 0xEA000066),   # "Search for Nintendo Zone": do not look for Nintendo's access points, connect as at the start
    0x25E99C: (0xEBFE334E, 0xEB019157),   # register the SpotPass task -> the code below
    # In the zeros at the end of the code: drop the task saved with Nintendo's address, then register it again with ours
    0x2C2F00: (0, 0xE92D4010),            # push {r4, lr}
    0x2C2F04: (0, 0xE1A04000),            # mov r4, r0
    0x2C2F08: (0, 0xEBFCA18A),            # bl unregister (0x1EB538)
    0x2C2F0C: (0, 0xE1A00004),            # mov r0, r4
    0x2C2F10: (0, 0xE8BD4010),            # pop {r4, lr}
    0x2C2F14: (0, 0xEAFCA1F0),            # b register (0x1EB6DC)
}
SERVERS = {   # address: length of the name there (and a zero after it)
    0x2D8EB1: 43, 0x2D8EDD: 43, 0x2D8F09: 43, 0x2D8F35: 36, 0x2D8F5A: 28, 0x2D8F77: 31, 0x2D8F97: 26, 0x2D8FB2: 40,
    0x2D8FDB: 40, 0x2D9004: 34, 0x2D9027: 29,
}


# The pages for no connection, downloaded when the network is not a Nintendo Zone: https://npdl.cdn.../NZOffPg/US/nzvBossContent_
OFFLINE = {0x2DB1B6: ('GB', 85), 0x2DB20C: ('JP', 85), 0x2DB262: ('US', 85)}


def patch(server):
    to = server.rstrip('/').encode('ascii')
    # The app only knows https://, rom:/, arc:/ and data:/ (0x1349CC); an http:// page ends in error 013-8404 with nothing sent
    if not to.startswith(b'https://') or len(to) > min(SERVERS.values()):
        raise ValueError(f'the server address has to start with https:// and have {min(SERVERS.values())} characters at most')
    out = [(a, new.to_bytes(4, 'little')) for a, (_, new) in CODE.items()]
    out += [(a, f'{server.rstrip("/")}/zone/{region}/nzvBossContent_'.encode('ascii').ljust(n, b'\0')) for a, (region, n) in OFFLINE.items()]
    return out + [(a, to.ljust(n, b'\0')) for a, n in SERVERS.items()]


def ips(records):
    return b'PATCH' + b''.join((a - BASE).to_bytes(3, 'big') + len(d).to_bytes(2, 'big') + d for a, d in sorted(records)) + b'EOF'


if __name__ == '__main__':
    data = ips(patch(sys.argv[1]))
    open(sys.argv[2], 'wb').write(data)
    print(len(data), 'bytes')
