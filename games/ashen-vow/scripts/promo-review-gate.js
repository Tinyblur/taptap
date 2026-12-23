'use strict';
// Offline gate: a visual decision is valid only for the exact two deliverables.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const slots = { banner: 'banner-4-1920x1080.png', square: 'square-1440.png' };
const observations = ['nativeRender', 'title', 'gameplayAtThumbnail', 'squareAdaptation'];

function verify(dir) {
  const review = JSON.parse(fs.readFileSync(path.join(dir, 'promo-review.json'), 'utf8'));
  if (review.decision !== 'APPROVE' || !review.reviewer?.trim()) throw Error('缺少有效视觉复核结论或复核人');
  for (const key of observations) {
    if (typeof review[key] !== 'string' || !review[key].trim()) throw Error('缺少实看记录：' + key);
  }
  for (const [key, name] of Object.entries(slots)) {
    const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, 'assets', name))).digest('hex');
    if (review.sha256?.[key] !== hash) throw Error(name + ' 不在本次批准的成图中；重新看两张最终图并记录哈希');
  }
}
function preauditAllowsSubmit(result) {
  return !!result && result.preaudit_status === 'passed' && Array.isArray(result.blockers) && result.blockers.length === 0 &&
    Array.isArray(result.warnings) && result.warnings.every(w => w?.code === 'AUDIT_REJECTED');
}
module.exports = { verify, preauditAllowsSubmit };
if (require.main === module) { verify(process.argv[2] || '.'); console.log('双图视觉复核与成图指纹一致'); }
