"""Build the production ASYM landing page (apps/landing) from page.html + official logo files.

Usage:
    cd apps/landing-src
    SITE_URL=https://asym-landing.zhafrantsanyy.workers.dev python3 build.py
"""
import os, re, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.environ.get('OUT_DIR', os.path.join(ROOT, 'apps', 'landing'))
LOGO = os.path.join(ROOT, 'brand', 'logo')
SITE = os.environ.get('SITE_URL', 'https://asym-landing.zhafrantsanyy.workers.dev').rstrip('/')

# Public Supabase config. The publishable key is meant for browsers; the waitlist table is insert-only via RLS.
SUPA_URL = 'https://movhrdkdpdxrqhhcdjen.supabase.co'
SUPA_KEY = 'sb_publishable_qKuSfK1D7dMVZ8vr8iPNaw_wfAPQaC5'


def clean_svg(path):
    s = open(path).read()
    s = re.sub(r'<metadata>.*?</metadata>', '', s, flags=re.S)
    return s.replace(' xmlns:c2pa="http://c2pa.org/manifest"', '').strip()


def lockup(cls):
    svg = clean_svg(os.path.join(LOGO, 'asym-lockup-horizontal-light.svg'))
    return svg.replace('<svg xmlns="http://www.w3.org/2000/svg"', f'<svg xmlns="http://www.w3.org/2000/svg" class="{cls}" role="img" aria-label="ASYM"', 1)


html = open(os.path.join(HERE, 'page.html')).read()
tokens = {
    '{{LOCKUP_LIGHT}}': lockup('lockup'),
    '{{LOCKUP_LIGHT_FOOT}}': lockup('lockup lockup-foot'),
    '{{SUPA_URL}}': SUPA_URL,
    '{{SUPA_KEY}}': SUPA_KEY,
    '{{OG_IMAGE}}': f'{SITE}/og.png' if SITE else 'og.png',
    '{{CANONICAL}}': f'<link rel="canonical" href="{SITE}/">' if SITE else '',
    '{{OG_URL}}': f'<meta property="og:url" content="{SITE}/">' if SITE else '',
}
for k, v in tokens.items():
    assert k in html, f'missing token {k}'
    html = html.replace(k, v)
left = re.findall(r'\{\{[A-Z_]+\}\}', html)
assert not left, f'unreplaced tokens: {left}'

os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w').write(html)

# The page no longer needs GSAP/Lenis.
shutil.rmtree(os.path.join(OUT, 'assets'), ignore_errors=True)

open(os.path.join(OUT, 'favicon.svg'), 'w').write(clean_svg(os.path.join(LOGO, 'asym-favicon.svg')) + '\n')
open(os.path.join(OUT, 'robots.txt'), 'w').write('User-agent: *\nAllow: /\n' + (f'Sitemap: {SITE}/sitemap.xml\n' if SITE else ''))
open(os.path.join(OUT, 'site.webmanifest'), 'w').write(
    '{"name":"ASYM","short_name":"ASYM","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},'
    '{"src":"icon-512.png","sizes":"512x512","type":"image/png"}],"theme_color":"#F2F0E9",'
    '"background_color":"#F2F0E9","display":"standalone","start_url":"./"}\n')
if SITE:
    open(os.path.join(OUT, 'sitemap.xml'), 'w').write(
        f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{SITE}/</loc></url></urlset>\n')

# --- Cloudflare Workers Static Assets (Workers Builds, root = apps/landing) ---
open(os.path.join(OUT, 'wrangler.jsonc'), 'w').write('''{
  // Static landing page served by Workers Static Assets. No Worker script.
  // Must match the Worker name in the Cloudflare dashboard (Workers & Pages).
  "name": "asym-landing",
  "compatibility_date": "2026-11-30",
  "assets": {
    "directory": ".",
    "html_handling": "auto-trailing-slash",
    "not_found_handling": "none"
  },
  "observability": { "enabled": true }
}
''')
open(os.path.join(OUT, '.assetsignore'), 'w').write('wrangler.jsonc\n.assetsignore\n')
open(os.path.join(OUT, '_headers'), 'w').write('''/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
''')
print('built', len(html), 'bytes ->', OUT)
