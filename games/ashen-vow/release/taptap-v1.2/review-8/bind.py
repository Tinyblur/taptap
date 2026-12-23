"""Bind only the two reviewed images. Run from games/ashen-vow after local approval."""
import hashlib
import json
import pathlib
import subprocess

out = pathlib.Path(__file__).resolve().parent
release = out.parent
target = ['--dev-id', '590839', '--app-id', '1187769']
def cli(*args):
    p = subprocess.run(['taptap-cli', *args, '--json'], check=True, capture_output=True, text=True)
    j = json.loads(p.stdout)
    if not j.get('ok'):
        raise RuntimeError(j.get('error'))
    return j['data']

def main():
    subprocess.run(['node', 'scripts/promo-review-gate.js', str(release)], check=True)
    assert cli('app','get-version',*target,'--data','{"version":"V-20261221-1"}')['result']['status'] == 'rejected'
    snap = cli('app','prepare-review-snapshot',*target)['result']
    assert str(snap['version_id']) == '1549178'
    fields = cli('app','get-module',*target,'--data','{"module_id":"assets-upload"}')['result']['fields']
    changes = []
    for field, filename, rule in [('banner_4','banner-4-1920x1080.png','header_banner'),('square_promo_image','square-1440.png','square_promo_image')]:
        p = (release/'assets'/filename).relative_to(pathlib.Path.cwd())
        assert cli('asset-library','+ai-image-validate',str(p),'--rule',rule)['valid']
        digest = hashlib.sha256(p.read_bytes()).hexdigest()
        data = cli('upload',str(p),*target,'--idempotency-key','av8-'+digest[:24],'--yes')
        changes.append({'field_id':field,'expected':fields[field]['current_value'],'value':{'url':data['url'],'info':data['info']}})
        print(field, data['assetId'], digest, flush=True)
    payload = json.dumps({'changes':changes},separators=(',',':'))
    cli('app','save-changes',*target,'--data',payload,'--dry-run')
    res = cli('app','save-changes',*target,'--data',payload,'--yes','--idempotency-key','av8-'+hashlib.sha256(payload.encode()).hexdigest()[:24])
    print(res)
    assert not res['result'].get('stale')

if __name__ == '__main__':
    main()
