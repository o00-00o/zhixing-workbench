from pathlib import Path
import base64, json, zipfile

root=Path(__file__).resolve().parent
src=root/'src'
out=root/'web'
out.mkdir(exist_ok=True)
manifest=json.loads((src/'manifest.json').read_text())
(root/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
artwork={}
for key in ('landscape','autumn','moon','peach','tea','lantern','tide','snow','lotus','dune','iris','reed'):
    token='__ART__' if key=='landscape' else f'__ART_{key.upper()}__'
    artwork[token]='data:image/svg+xml;base64,'+base64.b64encode((src/f'{key}.svg').read_bytes()).decode('ascii')
def expand(text):
    for token,uri in artwork.items():text=text.replace(token,uri)
    assert '__ART' not in text
    return text
payload={name:(src/name).read_bytes() for name in ['main.js','manifest.json']}
for name in ['dav.js','ical.js','plan.js','ledger.js','ledger-store.js','records.js','reconcile.js','record-store.js','tables.js','data-center.js','planner.js','organize.js','layout.js','preferences.js','project-panel.js','templates.js','ai-provider.js','ai-index.js','ai-store.js','ai-actions.js','ai-chat.js','ai-settings.js','ai-core.js','scene.js']:
    payload['main.js']+=b'\n'+(src/name).read_bytes()
payload['styles.css']=expand((src/'styles.css').read_text()).encode()
for name in ['planner.css','organize.css','projects.css','layout.css','tables.css','data-center.css','templates.css','preferences.css','theme-controls.css','ai-core.css','ai-actions.css','ai-settings.css','ai-chat.css','scene.css']:
    payload['styles.css']+=b'\n'+expand((src/name).read_text()).encode()
package=root/('zhixing-workbench-'+manifest['version']+'.zip')
with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as z:
    for name,content in payload.items():
        (out/name).write_bytes(content)
        z.writestr(manifest['id']+'/'+name,content)
    z.write(root/'LICENSE',manifest['id']+'/LICENSE')
print(package.name,package.stat().st_size)
