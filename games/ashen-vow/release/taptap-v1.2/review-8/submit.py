"""One-off v1.2 receipt. Requires the exact asset hashes from visual approval."""
import hashlib
import json
import subprocess
import sys
from bind import cli, out, release, target

def main():
    filenames = ['banner-4-1920x1080.png','square-1440.png']
    hashes = [hashlib.sha256((release/'assets'/n).read_bytes()).hexdigest() for n in filenames]
    assert hashes == sys.argv[1:], 'Visual approval must match both bound files'
    s = subprocess.run(['node','scripts/release-self-check.js'],capture_output=True,text=True)
    (out/'self-check.txt').write_text(s.stdout+s.stderr)
    print(s.stdout, s.stderr, flush=True)
    s.check_returncode()
    assert 'fail=0' in s.stdout
    assert cli('app','get-version',*target,'--data','{"version":"V-20261221-1"}')['result']['status'] in ('draft','rejected','editing')
    payload = '{"release_schedule":{"kind":"immediate"}}'
    pre = cli('app','precheck-review',*target,'--data',payload)['result']
    assert str(pre['version_id'])=='1549178' and pre['preaudit_status']=='passed' and pre['blockers']==[] and all(w['code']=='AUDIT_REJECTED' for w in pre['warnings'])
    cli('app','submit-review',*target,'--data',payload,'--dry-run')
    receipt=cli('app','submit-review',*target,'--data',payload,'--yes','--idempotency-key','av8-submit-'+hashes[0][:24])['result']
    (out/'submission.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print('Submission:',receipt,flush=True)
    state=cli('app','list-versions',*target)['result']['list']
    summary=[{k:v[k] for k in ['version','status','last_event','status_reason'] if k in v} for v in state]
    (out/'version-status.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
    print(summary)

if __name__=='__main__':
    main()
