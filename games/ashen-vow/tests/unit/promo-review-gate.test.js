'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { verify, preauditAllowsSubmit } = require('../../scripts/promo-review-gate');
const release = path.resolve(__dirname, '../../release/taptap-v1.2');
test('已上线双图及对应批准记录通过', () => verify(release));
test('P06：历史驳回可留证，新预审意见、只读阻塞、未完成或缺字段均不放行', () => {
  const ok = {preaudit_status:'passed',blockers:[],warnings:[{code:'AUDIT_REJECTED'}]};
  assert.equal(preauditAllowsSubmit(ok),true);
  for (const changes of [{warnings:[...ok.warnings,{code:'PREAUDIT'}]}, {blockers:[{code:'READ_ONLY'}]}, {preaudit_status:'pending'}, {warnings:null}, {blockers:undefined}]) {
    assert.equal(preauditAllowsSubmit({...ok,...changes}),false);
  }
});
for (const kind of ['missing','REVISE','no-observation','banner-4-1920x1080.png','square-1440.png']) {
  test('阻止提审：' + kind, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'promo-gate-'));
    t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
    fs.cpSync(path.join(release,'assets'),path.join(dir,'assets'),{recursive:true});
    const record = JSON.parse(fs.readFileSync(path.join(release,'promo-review.json')));
    if (kind==='REVISE') record.decision='REVISE';
    if (kind==='no-observation') record.gameplayAtThumbnail='';
    if (kind.endsWith('.png')) fs.appendFileSync(path.join(dir,'assets',kind),'changed');
    if (kind!=='missing') fs.writeFileSync(path.join(dir,'promo-review.json'),JSON.stringify(record));
    assert.throws(() => verify(dir));
  });
}
