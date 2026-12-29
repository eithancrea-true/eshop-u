"""Builds the Luma3DS patch that opens Nintendo Badge Arcade (USA, update 1.3.1) without Nintendo's servers.

  wsl python3 plugin3ds/badge/build_patch.py [--plain] [output.ips]

The patch is Badge Arcade Reclawed v0.6.0 by giunzione (MIT licence, reclawed/LICENSE):
https://github.com/giunzione/badge-arcade-reclawed . This assembles its definition with devkitARM.
accounts-usa-v1.3.1.toml adds ours: the game opens with a Pretendo account, or with none.
plays-usa-v1.3.1.toml too: plays are bought with eShop-U's simulated balance. With --plain the
result is Reclawed's own patch, byte for byte. It has only new instructions: nothing of the game.
"""
import os, re, subprocess, sys, tempfile, tomllib

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = '/opt/devkitpro/devkitARM/bin/arm-none-eabi-'


def assemble(asm, address, folder):
    """ARM code as it sits at `address`; '#0x...' branch targets are absolute addresses."""
    targets = set()

    def branch(m):
        targets.add(m.group(2))
        return f'{m.group(1)} at_{m.group(2)}'
    asm = re.sub(r'\b(bl?(?:eq|ne|cs|cc|mi|pl|vs|vc|hi|ls|ge|lt|gt|le|hs|lo)?)\s+#?(0x[0-9a-fA-F]+)\b', branch, asm)
    src, obj, elf, out = (os.path.join(folder, n) for n in ('a.s', 'a.o', 'a.elf', 'a.bin'))
    with open(src, 'w') as f:
        f.write('.syntax unified\n.arm\n.text\n.global _start\n_start:\n' + asm + '\n')
    run = lambda tool, *a: subprocess.run([TOOL + tool, *a], check=True)
    run('as', '-march=armv6k', '-mfpu=vfpv2', src, '-o', obj)
    run('ld', '-Ttext', hex(address), *(f'--defsym=at_{t}={t}' for t in targets), obj, '-o', elf)
    run('objcopy', '-O', 'binary', '-j', '.text', elf, out)
    with open(out, 'rb') as f:
        return f.read()


def build(path, *more):
    with open(path, 'rb') as f:
        spec = tomllib.load(f)
    for extra in more:
        with open(extra, 'rb') as f:
            added = tomllib.load(f)['patch']
        gone = {p['address'] for p in added if p.get('replaces')}
        assert gone <= {p['address'] for p in spec['patch']}, 'nothing to replace'
        spec['patch'] = [p for p in spec['patch'] if p['address'] not in gone] + added
    base, values = spec['meta']['code_base'], dict(spec['vars'], week_ms=7 * 24 * 3600 * 1000)
    ips, end = b'', 0
    with tempfile.TemporaryDirectory() as folder:
        for p in sorted(spec['patch'], key=lambda p: p['address']):
            code = assemble(re.sub(r'\$\{(\w+)\}', lambda m: str(values[m.group(1)]), p['asm']), p['address'], folder)
            assert code and len(code) <= p.get('dead_code', {}).get('size', 0xFFFF)
            assert p['address'] >= end, 'patches overlap'
            end = p['address'] + len(code)
            ips += (p['address'] - base).to_bytes(3, 'big') + len(code).to_bytes(2, 'big') + code
    return b'PATCH' + ips + b'EOF', spec['meta']['title_id']


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--plain']
    ours = [] if '--plain' in sys.argv else [os.path.join(HERE, f'{n}-usa-v1.3.1.toml') for n in ('accounts', 'plays')]
    data, title = build(os.path.join(HERE, 'reclawed', 'usa-v1.3.1.toml'), *ours)
    out = args[0] if args else os.path.join(HERE, 'build', title, 'code.ips')
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'wb') as f:
        f.write(data)
    print(out, len(data))
