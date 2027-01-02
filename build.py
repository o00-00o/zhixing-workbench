from pathlib import Path
import base64, json, zipfile, re

root=Path(__file__).resolve().parent
src=root/'src'
out=root/'web'
manifest=json.loads((src/'manifest.json').read_text())
(root/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
artwork={}
night_rules=[]
night_layer=(src/'night-layer.svg').read_text()
# Remove only the large daylight discs and halos, keeping the original landscape.
def night_picture(key,svg):
    svg,count=re.subn(r'<circle\b[^>]*\sr="[2-9][0-9]"[^>]*/>', '', svg)
    if not count:raise ValueError('Check sky artwork for '+key)
    if key=='iris':
        svg,n=re.subn(r'<path d="M849 26A31 [^>]*/>', '', svg)
        if n!=1:raise ValueError('Check original crescent')
    return svg.replace('</svg>',night_layer+'</svg>').encode()

for key in ('landscape','autumn','moon','peach','tea','lantern','tide','snow','lotus','dune','iris','reed'):
    token='__ART__' if key=='landscape' else f'__ART_{key.upper()}__'
    artwork[token]='data:image/svg+xml;base64,'+base64.b64encode((src/f'{key}.svg').read_bytes()).decode('ascii')
    theme='forest' if key=='landscape' else key
    picture=night_picture(key,(src/f'{key}.svg').read_text())
    uri='data:image/svg+xml;base64,'+base64.b64encode(picture).decode('ascii')
    night_rules.append(f'.theme-dark .zxob.zh-theme-{theme} .zh-hero,.theme-dark .zh-theme-card-art[data-theme={theme}]{{background-image:url({uri});background-blend-mode:normal}}')
def expand(text):
    for token,uri in artwork.items():text=text.replace(token,uri)
    assert '__ART' not in text
    return text
payload={name:(src/name).read_bytes() for name in ['main.js','manifest.json']}
for module in ['ai-clues','ai-checkpoints','ai-linked','ai-evidence','ai-synthesis','ai-watch','ai-insights','ai-event-intent','ai-auto-event',
               'ai-life','ai-adjust','ai-combo','ai-reslot','ai-intent-review','ai-day-guide',
               'scene-candidates','scene-policy','scene-feedback','ai-folder','ai-access','ai-access-log','ai-access-picker','ai-note-turn','ai-welcome']:
    payload['main.js']+=b'\n'+(src/(module+'.js')).read_bytes()
for name in ['calendar-page.js','todo-page.js','ical.js','plan.js','ledger.js','ledger-store.js','records.js','reconcile.js','record-store.js','tables.js','data-center.js','planner.js','organize.js','layout.js','preferences.js','project-panel.js','templates.js','ai-provider.js','ai-index.js','ai-store.js','ai-actions.js','ai-tools.js','ai-agent.js','ai-chat.js','ai-settings.js','ai-core.js','scene.js']:
    payload['main.js']+=b'\n'+(src/name).read_bytes()
for name in ['ai-news.js','ai-exa.js','ai-web.js','ai-skills.js','ai-mcp.js','ai-week.js','ai-diagnose.js','ai-planner.js','ai-batch.js','ai-brief.js','ai-semantic.js','sidebar.js']:
    payload['main.js']+=b'\n'+(src/name).read_bytes()
payload['styles.css']=expand((src/'styles.css').read_text()).encode()
for name in ['planner.css','organize.css','projects.css','layout.css','tables.css','data-center.css','templates.css','preferences.css','theme-controls.css','ai-core.css','ai-actions.css','ai-settings.css','ai-chat.css','scene.css','pages.css','calendar-page.css','todo-page.css']:
    payload['styles.css']+=b'\n'+expand((src/name).read_text()).encode()
payload['styles.css']+=b'\n'+(src/'ai-brief.css').read_bytes()
payload['styles.css']+=b'\n'+(src/'scene-feedback.css').read_bytes()
payload['styles.css']+=b'\n'+(src/'minimal.css').read_bytes()
payload['styles.css']+=b'\n'+(src/'sidebar.css').read_bytes()
for module in ['ai-sheet','ai-destination','ai-record','ai-capture']:
    payload['main.js']+=b'\n'+(src/(module+'.js')).read_bytes()
    payload['styles.css']+=b'\n'+(src/(module+'.css')).read_bytes()
payload['main.js']+=b'\n'+(src/'ai-flow.js').read_bytes()
payload['styles.css']+=b'\n'+(src/'ai-project-review.css').read_bytes()
for name in ['home-focus.js','home-recall.js','change-store.js','file-extract.js','health-check.js','health-backup.js','health-guard.js','health-auto.js']:
    payload['main.js']+=b'\n'+(src/name).read_bytes()
for module in ['board10','files10','report10','home-layout','home-week','change-panel','file-panel','health-restore','health-ui']:
    payload['main.js']+=b'\n'+(src/(module+'.js')).read_bytes()
    payload['styles.css']+=b'\n'+(src/(module+'.css')).read_bytes()
payload['styles.css']+=('\n'+'\n'.join(night_rules)+'\n').encode()
for surface in ['base','home','chat','agenda','tasks','projects','recent','dialog','chart']:
    payload['styles.css']+=b'\n'+(src/('calm-'+surface+'.css')).read_bytes()
payload['main.js']+=b'\n'+(src/'board-tabs.js').read_bytes()
payload['styles.css']+=b'\n'+(src/'board-tabs.css').read_bytes()
payload['main.js']+=b'\n'+(src/'chat-picker.js').read_bytes()
for name in ['chat-picker.css','chat-refs.css']:
    payload['styles.css']+=b'\n'+(src/name).read_bytes()
for surface in ['shell','chat','projects','plan','forms']:
    payload['styles.css']+=b'\n'+(src/('polish-'+surface+'.css')).read_bytes()
for name in ['ai-welcome.css','chat-reading.css','home-refresh.css']:
    payload['styles.css']+=b'\n'+(src/name).read_bytes()
# Emit each repeated daytime image once; keep night and preview selectors intact.
for token,name in [('__ART__','forest'),('__ART_AUTUMN__','autumn'),('__ART_MOON__','moon')]:
    image=('url('+artwork[token]+')').encode()
    css=payload['styles.css']
    assert css.count(image)>=2
    var=('--zh-art-'+name).encode()
    payload['styles.css']=b'.zxob .zh-hero,.zh-theme-card-art{'+var+b':'+image+b'}\n'+css.replace(image,b'var('+var+b')')
package=root/('zhixing-workbench-'+manifest['version']+'.zip')
out.mkdir(exist_ok=True)
with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as z:
    for name,data in payload.items():
        (out/name).write_bytes(data);z.writestr(manifest['id']+'/'+name,data)
    z.write(root/'LICENSE',manifest['id']+'/LICENSE')
with zipfile.ZipFile(package) as z:assert not z.testzip()
