"""Build the production ASYM landing site from the live artifact body + official logo files."""
import re, os, shutil, sys
HERE=os.path.dirname(os.path.abspath(__file__))
SRC=os.environ.get('SRC_HTML',os.path.join(HERE,'source.html'))
LIBS=os.environ.get('LIBS_DIR','')  # folder with npm-packed gsap-3.12.5/ and lenis-1.1.13/; if empty, existing vendor files are kept
ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
OUT=os.environ.get('OUT_DIR',os.path.join(ROOT,'apps','landing'))
LOGO=os.path.join(ROOT,'brand','logo')
SUPA_URL='https://movhrdkdpdxrqhhcdjen.supabase.co'
SUPA_KEY='sb_publishable_qKuSfK1D7dMVZ8vr8iPNaw_wfAPQaC5'

def clean_svg(path):
    s=open(path).read()
    s=re.sub(r'<metadata>.*?</metadata>','',s,flags=re.S)
    return s.replace(' xmlns:c2pa="http://c2pa.org/manifest"','')

body=open(SRC).read()
def rep(a,b,count=1):
    global body
    assert body.count(a)>=1, 'missing: '+a[:80]
    body=body.replace(a,b) if count==0 else body.replace(a,b,count)

# --- strip artifact-only head bits (moved into real <head>) ---
head_bits=re.search(r'^\s*<title>.*?</title>\s*<meta name="claude:viewport-fit-sides"[^>]*>\s*<meta name="description"[^>]*>\s*',body,flags=re.S)
assert head_bits
body=body[head_bits.end():]

# --- nav: official horizontal lockup (outlined wordmark) ---
lockup=clean_svg(f'{LOGO}/asym-lockup-horizontal-dark.svg').replace('<svg xmlns="http://www.w3.org/2000/svg"','<svg class="lockup" role="img" aria-label="ASYM"',1)
nav_old=re.search(r'<a class="brand" href="#top" aria-label="ASYM, ke atas halaman">\s*<svg aria-hidden="true" viewBox="4 4 96 96">.*?</svg>\s*ASYM\s*</a>',body,flags=re.S)
assert nav_old
body=body[:nav_old.start()]+'<a class="brand" href="#top" aria-label="ASYM, ke atas halaman">'+lockup+'</a>'+body[nav_old.end():]
rep('.brand svg{width:28px;height:28px}','.brand .lockup{height:30px;width:auto;display:block}')

# --- footer giant: symbol + outlined wordmark ---
sym=clean_svg(f'{LOGO}/asym-symbol-dark.svg').replace('<svg xmlns="http://www.w3.org/2000/svg"','<svg class="g-sym"',1)
word=clean_svg(f'{LOGO}/asym-wordmark-dark.svg').replace('<svg xmlns="http://www.w3.org/2000/svg"','<svg class="g-word"',1)
g_old=re.search(r'<div class="giant" id="giant" aria-hidden="true">.*?</div>',body,flags=re.S)
assert g_old
body=body[:g_old.start()]+'<div class="giant" id="giant" aria-hidden="true">\n    '+sym+'\n    '+word+'\n  </div>'+body[g_old.end():]
rep(""".giant{display:flex;align-items:flex-end;gap:2.4vw;margin-top:clamp(40px,6vw,80px);line-height:.74;user-select:none;margin-bottom:-3.2vw;padding-left:var(--gut-l)}
.giant svg{width:11vw;height:auto;flex:none;margin-bottom:3.6vw}
.giant span{font-family:var(--f-display);font-weight:700;font-size:21vw;letter-spacing:.04em;color:var(--paper);display:block}""",
""".giant{display:flex;align-items:flex-end;gap:3vw;margin-top:clamp(40px,6vw,80px);user-select:none;margin-bottom:-2.4vw;padding-left:var(--gut-l);padding-right:var(--gut-r)}
.giant{--gh:calc((94vw - 48px) / 4.65)}
.giant .g-sym{width:var(--gh);height:auto;flex:none}
.giant .g-word{width:calc(var(--gh) * 3.643);height:auto;flex:none;display:block}""")
rep("G.fromTo('#giant span',{yPercent:60},{yPercent:0,","G.fromTo('#giant .g-word',{yPercent:40},{yPercent:0,")
rep("G.fromTo('#giant svg',{rotate:-8,yPercent:30},{rotate:0,yPercent:0,","G.fromTo('#giant .g-sym',{yPercent:30},{yPercent:0,")

# --- vendor scripts (self-hosted) ---
rep('<script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>','<script src="assets/vendor/gsap.min.js" defer></script>')
rep('<script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js"></script>','<script src="assets/vendor/ScrollTrigger.min.js" defer></script>')
rep('<script src="https://cdn.jsdelivr.net/npm/lenis@1.1.13/dist/lenis.min.js"></script>','<script src="assets/vendor/lenis.min.js" defer></script>')
# inline scripts must run after deferred vendor scripts
rep("<script>\n(function(){\n'use strict';","<script>\ndocument.addEventListener('DOMContentLoaded',function(){\n'use strict';")

# --- waitlist: Supabase instead of artifact db ---
wl=re.search(r'/\* ---------- waitlist \(artifact db\) ---------- \*/.*?\n\}\)\(\);\n</script>',body,flags=re.S)
assert wl, 'waitlist block'
new_wl=r"""/* ---------- waitlist (Supabase, insert-only) ---------- */
(function(){
  var API='__URL__/rest/v1/waitlist', KEY='__KEY__';
  var form=document.getElementById('wl'), done=document.getElementById('done'),
      err=document.getElementById('err'), btn=document.getElementById('submitBtn'), btnTxt=document.getElementById('submitTxt');
  var sel=document.getElementById('f-level');
  sel.addEventListener('change',function(){sel.classList.toggle('has',!!sel.value);});
  function showErr(m){ err.textContent=m; err.hidden=false; }
  function showDone(email,title){
    document.getElementById('doneEmail').textContent=email||'';
    document.getElementById('doneTitle').textContent=title||'Kamu sudah masuk waitlist.';
    form.hidden=true; done.hidden=false;
  }
  try{ var saved=localStorage.getItem('asym_waitlist_email'); if(saved) showDone(saved); }catch(e){}
  document.getElementById('editBtn').addEventListener('click',function(){
    try{localStorage.removeItem('asym_waitlist_email');}catch(e){}
    done.hidden=true; form.hidden=false; form.elements.email.focus();
  });
  form.addEventListener('submit',async function(e){
    e.preventDefault(); err.hidden=true;
    var name=form.elements.name.value.trim(), email=form.elements.email.value.trim().toLowerCase(), level=sel.value;
    if(form.elements.company && form.elements.company.value){ showDone(email); return; } // honeypot
    if(!name) return showErr('Isi namamu dulu.');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr('Email belum valid. Contoh: kamu@email.com');
    if(!level) return showErr('Pilih pengalamanmu.');
    if(!document.getElementById('f-consent').checked) return showErr('Centang persetujuan untuk melanjutkan.');
    btn.disabled=true; btnTxt.textContent='Menyimpan…';
    var ref=''; try{ ref=(document.referrer||'').slice(0,300); }catch(x){}
    var params=new URLSearchParams(location.search); var src=(params.get('utm_source')||'landing-web').slice(0,40);
    try{
      var res=await fetch(API,{method:'POST',headers:{'apikey':KEY,'Content-Type':'application/json','Prefer':'return=minimal'},
        body:JSON.stringify({name:name,email:email,level:level,consent:true,source:src,referrer:ref||null})});
      if(res.status===201||res.status===204){
        try{localStorage.setItem('asym_waitlist_email',email);}catch(x){}
        showDone(email);
      }else if(res.status===409){
        try{localStorage.setItem('asym_waitlist_email',email);}catch(x){}
        showDone(email,'Email ini sudah ada di waitlist.');
      }else{
        showErr('Pendaftaran belum tersimpan (kode '+res.status+'). Coba lagi sebentar lagi.');
      }
    }catch(x){ showErr('Tidak bisa terhubung. Periksa koneksimu, lalu coba lagi.'); }
    finally{ btn.disabled=false; btnTxt.textContent='Gabung waitlist'; }
  });
})();
</script>""".replace('__URL__',SUPA_URL).replace('__KEY__',SUPA_KEY)
body=body[:wl.start()]+new_wl+body[wl.end():]
# honeypot field
rep('<label class="consent" for="f-consent">','<div class="hp" aria-hidden="true"><label for="f-company">Perusahaan</label><input id="f-company" name="company" type="text" tabindex="-1" autocomplete="off"></div>\n        <label class="consent" for="f-consent">')
rep('.consent{display:grid;','.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}\n.consent{display:grid;')
# done-state copy no longer mentions "Ubah data" semantics of db; keep button text
rep('<button class="ghost" type="button" id="editBtn">Ubah data</button>','<button class="ghost" type="button" id="editBtn">Daftarkan email lain</button>')

# --- check the dangling outer IIFE close matches DOMContentLoaded wrapper ---
# the main block ends with "\n})();\n\n/* ---------- waitlist" -> make it close the listener
m=re.search(r"\n\}\)\(\);\n\n/\* ---------- waitlist \(Supabase",body)
assert m, 'main close'
body=body[:m.start()]+"\n});\n\n/* ---------- waitlist (Supabase"+body[m.end():]
# waitlist IIFE also needs DOM; it's at end of body so fine.

TITLE='ASYM · Small Input. Exponential Potential.'
DESC='Belajar memanfaatkan peluang asimetris lewat teknologi, dimulai dari Liquidity Providing. Gabung waitlist founding batch LP Mastery.'
SITE=os.environ.get('SITE_URL','').rstrip('/')
og=(SITE+'/og.png') if SITE else 'og.png'
head=f"""<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE}</title>
<meta name="description" content="{DESC}">
<meta name="theme-color" content="#0D1014">
<meta name="color-scheme" content="dark">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="site.webmanifest">
{'<link rel="canonical" href="'+SITE+'/">' if SITE else ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="ASYM">
<meta property="og:locale" content="id_ID">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="{DESC}">
<meta property="og:image" content="{og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
{'<meta property="og:url" content="'+SITE+'/">' if SITE else ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{TITLE}">
<meta name="twitter:description" content="{DESC}">
<meta name="twitter:image" content="{og}">
<link rel="preconnect" href="https://movhrdkdpdxrqhhcdjen.supabase.co" crossorigin>
"""
# move Google Fonts links into head
fonts=re.search(r'<link rel="preconnect" href="https://fonts.googleapis.com">\s*<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\s*<link rel="stylesheet" href="https://fonts.googleapis.com/css2[^>]*>\s*',body)
assert fonts
head+=fonts.group(0)
body=body[:fonts.start()]+body[fonts.end():]
style=re.search(r'<style>.*?</style>\s*',body,flags=re.S)
head+=style.group(0)+'</head>\n<body>\n'
body=body[:style.start()]+body[style.end():]
html=head+body.strip()+'\n</body>\n</html>\n'

os.makedirs(f'{OUT}/assets/vendor',exist_ok=True)
open(f'{OUT}/index.html','w').write(html)
if LIBS:
    shutil.copy(f'{LIBS}/gsap-3.12.5/package/dist/gsap.min.js',f'{OUT}/assets/vendor/gsap.min.js')
    shutil.copy(f'{LIBS}/gsap-3.12.5/package/dist/ScrollTrigger.min.js',f'{OUT}/assets/vendor/ScrollTrigger.min.js')
    shutil.copy(f'{LIBS}/lenis-1.1.13/package/dist/lenis.min.js',f'{OUT}/assets/vendor/lenis.min.js')
open(f'{OUT}/favicon.svg','w').write(clean_svg(f'{LOGO}/asym-favicon.svg'))
open(f'{OUT}/robots.txt','w').write('User-agent: *\nAllow: /\n'+(f'Sitemap: {SITE}/sitemap.xml\n' if SITE else ''))
open(f'{OUT}/site.webmanifest','w').write('{"name":"ASYM","short_name":"ASYM","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icon-512.png","sizes":"512x512","type":"image/png"}],"theme_color":"#0D1014","background_color":"#0D1014","display":"standalone","start_url":"./"}\n')
# --- Cloudflare Workers Static Assets (deployed via Workers Builds, root = apps/landing) ---
for stale in ('.nojekyll','vercel.json'):
    if os.path.exists(f'{OUT}/{stale}'): os.remove(f'{OUT}/{stale}')
open(f'{OUT}/wrangler.jsonc','w').write('''{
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
# Keep deploy config out of the public assets.
open(f'{OUT}/.assetsignore','w').write('wrangler.jsonc\n.assetsignore\n')
open(f'{OUT}/_headers','w').write('''/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN

/assets/*
  Cache-Control: public, max-age=604800
''')
if SITE:
    open(f'{OUT}/sitemap.xml','w').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{SITE}/</loc></url></urlset>\n')
print('built',len(html),'bytes')
