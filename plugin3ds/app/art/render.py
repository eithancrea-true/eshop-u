"""Render eShop-U Config's pictures from the project's SVG logo (assets/logo) with headless Edge/Chrome.

  python art/render.py        (from plugin3ds/app; writes icon.png, gfx/*.png and art/banner*.png)

Outputs (all committed, so building the app does not need a browser):
  icon.png              48x48  SMDH icon (HOME menu), on white
  gfx/icon.png          64x64  app UI: the bag icon (transparent)
  gfx/logo.png          192x70 app UI: the light wordmark for the dark header (transparent)
  art/banner.png        256x128 flat banner (2D fallback for bannertool)
  art/banner_back.png   256x128 3D banner: back layer (background)
  art/banner_front.png  256x128 3D banner: front layer (logo, transparent)
"""
import os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
ICON = open(os.path.join(HERE, 'eshop-u-icon.svg'), encoding='utf-8').read()
LOGO = open(os.path.join(HERE, 'eshop-u-logo-light.svg'), encoding='utf-8').read()
BROWSERS = [r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
            r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
            r'C:\Program Files\Google\Chrome\Application\chrome.exe', 'msedge', 'chromium', 'google-chrome']


def inline(svg, w, h):
    """The SVG sized to w x h (keeps its viewBox)."""
    svg = svg.split('?>')[-1]
    return svg.replace('width="256" height="256"', f'width="{w}" height="{h}"') \
              .replace('width="656" height="240"', f'width="{w}" height="{h}"')


def page(w, h, body, bg='transparent'):
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html{{margin:0;padding:0;background:transparent}}body{{margin:0;padding:0;position:relative;width:{w}px;height:{h}px;overflow:hidden;background:{bg}}}
.c{{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}}
</style></head><body>{body}</body></html>'''


def render(html, w, h, out):
    browser = next((b for b in BROWSERS if shutil.which(b) or os.path.isfile(b)), None)
    if not browser:
        sys.exit('needs Edge or Chrome')
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, 'p.html')
        with open(src, 'w', encoding='utf-8') as f:
            f.write(html)
        png = os.path.join(tmp, 'p.png')
        subprocess.run([browser, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                        f'--user-data-dir={os.path.join(tmp, "prof")}', '--default-background-color=00000000',
                        f'--window-size={max(w, 640)},{max(h, 480)}', f'--screenshot={png}', 'file:///' + src.replace('\\', '/')],
                       check=True, capture_output=True, timeout=60)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        from PIL import Image   # the browser window has a minimum size: keep the page's corner
        Image.open(png).crop((0, 0, w, h)).save(out)
    print('wrote', os.path.relpath(out, APP))


BANNER_BG = ('<div style="position:absolute;inset:0;background:radial-gradient(circle at 30% 20%,#FFA41B 0%,'
             '#F2506E 45%,#7C3AED 100%)"></div>'
             '<div style="position:absolute;left:-30px;top:70px;width:320px;height:120px;border-radius:50%;'
             'background:rgba(255,255,255,.12)"></div>')
BANNER_LOGO = (f'<div class="c" style="flex-direction:column;gap:2px">{inline(LOGO, 200, 73)}'
               '<div style="font:bold 17px Segoe UI,Arial,sans-serif;color:#fff;letter-spacing:4px;'
               'text-shadow:0 2px 3px rgba(60,0,90,.5)">CONFIG</div></div>')

if __name__ == '__main__':
    render(page(48, 48, f'<div class="c">{inline(ICON, 46, 46)}</div>', '#ffffff'), 48, 48, os.path.join(APP, 'icon.png'))
    render(page(64, 64, f'<div class="c">{inline(ICON, 64, 64)}</div>'), 64, 64, os.path.join(APP, 'gfx', 'icon.png'))
    render(page(192, 70, f'<div class="c">{inline(LOGO, 192, 70)}</div>'), 192, 70, os.path.join(APP, 'gfx', 'logo.png'))
    render(page(256, 128, BANNER_BG + BANNER_LOGO), 256, 128, os.path.join(HERE, 'banner.png'))
    render(page(256, 128, BANNER_BG), 256, 128, os.path.join(HERE, 'banner_back.png'))
    render(page(256, 128, BANNER_LOGO), 256, 128, os.path.join(HERE, 'banner_front.png'))
