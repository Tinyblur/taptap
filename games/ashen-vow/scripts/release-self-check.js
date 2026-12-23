#!/usr/bin/env node
/*
 * 上线前自检（TapTap H5）：
 *   1) 本地宣传图规格 + OCR 仅允许游戏标题/英文标题（拦截 HUD/伤害数字/额外文案）；
 *   2) 平台商店素材与本地新版素材像素一致（防止平台仍是旧素材或未保存）；
 *   3) 读取最近一次审核驳回原因并作为历史风险展示；若驳回涉及宣传图，要求本地素材已更新；
 *   4) 复核快照 + 预检：blockers/warnings 为空、preaudit_status=passed；
 *   5) 包体/广告开关等关键字段回读。
 * 运行（需已登录 taptap-cli）：
 *   cd games/ashen-vow && node scripts/release-self-check.js
 * 可用环境变量覆盖：RELEASE_DIR（默认 release/taptap-v1.2）、BOOK_TITLE/BOOK_TITLE_EN 等。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const RELEASE_DIR = process.env.RELEASE_DIR ? path.resolve(process.env.RELEASE_DIR) : path.join(ROOT, 'release', 'taptap-v1.2');
const DEV_ID = process.env.TAPTAP_DEV_ID || '590839';
const APP_ID = process.env.TAPTAP_APP_ID || '1187769';
const TITLE_CN = process.env.BOOK_TITLE || '余火誓约';
const TITLE_EN = process.env.BOOK_TITLE_EN || 'EMBER VOW';
// TapTap 官方规则：宣传图只允许出现准确游戏名，不得自造英文翻译或额外 Logo
const ALLOWED_TEXTS = new Set([norm(TITLE_CN)]);
const fails = [];
const passes = [];
function norm(s) { return String(s || '').replace(/\s+/g, '').replace(/[，,。.、!！?？：:；;·\-—·]/g, '').toUpperCase(); }
function levenshtein(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  const dp = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { let prev = dp[0]; dp[0] = i; for (let j = 1; j <= n; j++) { const tmp = dp[j]; dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = tmp; } }
  return dp[n];
}
function titleLike(s) {
  const n = norm(s);
  for (const a of ALLOWED_TEXTS) {
    if (n === a) return true;
    const maxLen = Math.max(n.length, a.length);
    if (maxLen && levenshtein(n, a) / maxLen <= 0.25) return true;
  }
  return false;
}
function ok(msg) { passes.push(msg); console.log('  PASS  ' + msg); }
function fail(msg) { fails.push(msg); console.log('  FAIL  ' + msg); }
function info(msg) { console.log('  INFO  ' + msg); }
function runCli(args, acceptFail) {
  try {
    const out = execFileSync('taptap-cli', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out);
  } catch (e) {
    const raw = (e.stdout || '') + (e.stderr || '');
    try { const d = JSON.parse(raw); if (acceptFail) return d; return d; } catch (err) {}
    if (acceptFail) return { ok: false, error: { message: raw.slice(0, 400) } };
    throw new Error('taptap-cli ' + args[0] + ' 失败：' + raw.slice(0, 400));
  }
}
function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length };
}
function pixelEqual(a, b) {
  const py = `from PIL import Image\nimport sys\na=Image.open(sys.argv[1]).convert('RGB'); b=Image.open(sys.argv[2]).convert('RGB')\nif a.size!=b.size: print('SIZE'); raise SystemExit\nimport numpy as np\nprint('SAME' if np.array_equal(np.asarray(a),np.asarray(b)) else 'DIFF')`;
  return execFileSync('python3', ['-c', py, a, b], { encoding: 'utf8' }).trim() === 'SAME';
}
function ocr(files) {
  const out = execFileSync('swift', [path.join(__dirname, 'ocr-image.swift'), ...files], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(out);
}
function toneStats(file) {
  const py = `from PIL import Image\nimport numpy as np, json, sys\na=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float)\nlum=0.299*a[:,:,0]+0.587*a[:,:,1]+0.114*a[:,:,2]\nprint(json.dumps({'mean':float(lum.mean()),'dark':float((lum<45).mean()),'bright':float((lum>190).mean())}))`;
  return JSON.parse(execFileSync('python3', ['-c', py, file], { encoding: 'utf8' }));
}
function checkAsset(label, file, expectW, expectH, maxBytes) {
  if (!fs.existsSync(file)) { fail(`${label} 文件不存在：${file}`); return; }
  const sz = pngSize(file);
  if (!sz) { fail(`${label} 不是有效 PNG：${file}`); return; }
  if (sz.width !== expectW || sz.height !== expectH) fail(`${label} 尺寸 ${sz.width}×${sz.height}，要求 ${expectW}×${expectH}`);
  else ok(`${label} 尺寸 ${sz.width}×${expectH}`);
  if (sz.bytes > maxBytes) fail(`${label} 大小 ${sz.bytes} 超过 ${maxBytes}`);
  else ok(`${label} 大小 ${(sz.bytes / 1024).toFixed(0)} KB ≤ ${(maxBytes / 1024 / 1024).toFixed(0)} MB`);
  const t = toneStats(file);
  if (t.mean < 110 || t.dark > 0.35) fail(`${label} 整体过暗/暗部过多（亮度均值 ${t.mean.toFixed(0)}，暗像素占比 ${(t.dark * 100).toFixed(0)}%）；建议明亮暖色编辑推荐风格`);
  else ok(`${label} 明暗/可读性检查通过（亮度均值 ${t.mean.toFixed(0)}，暗像素 ${(t.dark * 100).toFixed(0)}%，亮像素 ${(t.bright * 100).toFixed(0)}%）`);
}
(async () => {
  console.log('\n== 1. 本地宣传图规格与文案 ==');
  const assetsDir = path.join(RELEASE_DIR, 'assets');
  const banner = path.join(assetsDir, 'banner-4-1920x1080.png');
  const square = path.join(assetsDir, 'square-1440.png');
  checkAsset('16:9 宣传图', banner, 1920, 1080, 4 * 1024 * 1024);
  checkAsset('1:1 宣传图', square, 1440, 1440, 4 * 1024 * 1024);

  console.log('\n== 1b. TapTap 官方素材规则本地校验 ==');
  for (const [file, rule, label] of [[banner, 'header_banner', '16:9 宣传图'], [square, 'square_promo_image', '1:1 宣传图']]) {
    if (!fs.existsSync(file)) { fail(`${label} 不存在，无法做官方规则校验`); continue; }
    const v = runCli(['asset-library', '+ai-image-validate', path.relative(ROOT, file), '--rule', rule, '--json'], true);
    if (v && v.ok && v.data && v.data.valid === true) ok(`${label} 官方规则校验 valid=true（人工复核项：${(v.data.manual_checks || []).length} 项）`);
    else fail(`${label} 官方规则校验失败：` + JSON.stringify(v && (v.data || v.error)).slice(0, 300));
  }

  console.log('\n== 2. 本地宣传图 OCR（仅允许准确游戏名） ==');
  const ocrFiles = [banner, square].filter(fs.existsSync);
  if (ocrFiles.length) {
    const rows = ocr(ocrFiles);
    for (const f of ocrFiles) {
      const label = path.basename(f);
      const texts = rows.filter(r => r.path === f && !r.error);
      ok(`${label} OCR 识别结果：${[...new Set(texts.map(r => r.text))].join(' / ') || '(无)'}`);
      const cnTitleObs = texts.filter(r => /[\u4e00-\u9fff]/.test(r.text) && titleLike(r.text) && norm(r.text).length >= 4);
      if (!cnTitleObs.length) fail(`${label} 未识别到完整中文游戏标题「${TITLE_CN}」（可能被裁切/换行/拆字）`);
      else ok(`${label} 已识别到完整中文标题（单行）`);
      const extra = texts.filter(r => r.confidence >= 0.5 && !titleLike(r.text));
      if (extra.length) fail(`${label} 检测到标题以外的文字：${extra.map(r => `“${r.text}”(${r.confidence.toFixed(2)})`).join('、')}`);
      else ok(`${label} 未检测到标题以外的文字（置信度≥0.5）`);
      const lowExtra = texts.filter(r => r.confidence < 0.5 && !titleLike(r.text));
      if (lowExtra.length) info(`${label} 低置信度噪声（忽略）：${lowExtra.map(r => `“${r.text}”(${r.confidence.toFixed(2)})`).join('、')}`);
      // 标题/英文标题不得贴边或被裁切（Vision 坐标：x 从左到右，y 从下到上）
      const titleObs = texts.filter(r => titleLike(r.text) && r.x !== undefined);
      if (titleObs.length) {
        const clipped = titleObs.filter(r => r.x < 0.015 || (r.x + r.w) > 0.985);
        if (clipped.length) fail(`${label} 标题贴边/被裁切：${clipped.map(r => `“${r.text}” x=${r.x.toFixed(3)} w=${r.w.toFixed(3)}`).join('、')}`);
        else ok(`${label} 标题完整、未贴边/未裁切`);
      }
    }
  }

  console.log('\n== 3. 平台最新审核记录（历史风险） ==');
  let lastRejectedTs = 0, lastRejectReason = '';
  const versions = runCli(['app', 'list-versions', '--dev-id', DEV_ID, '--app-id', APP_ID, '--json'], true);
  const list = versions && versions.ok ? (versions.data.result.list || []) : [];
  for (const v of list) {
    const d = runCli(['app', 'get-version', '--dev-id', DEV_ID, '--app-id', APP_ID, '--data', JSON.stringify({ version: v.version }), '--json'], true);
    if (!d || !d.ok) continue;
    const logs = (d.data.result.logs || []).filter(l => l.event === 'review_rejected');
    for (const l of logs) {
      const ts = Number(l.updated_time || 0);
      if (ts >= lastRejectedTs) { lastRejectedTs = ts; lastRejectReason = l.reason || l.note || ''; }
    }
  }
  if (lastRejectReason) {
    info(`最近驳回（${new Date(lastRejectedTs * 1000).toLocaleString('zh-CN')}）：${lastRejectReason.replace(/\n/g, ' / ').slice(0, 500)}`);
    if (/宣传图|素材/.test(lastRejectReason)) {
      const mtB = fs.existsSync(banner) ? fs.statSync(banner).mtimeMs / 1000 : 0;
      const mtS = fs.existsSync(square) ? fs.statSync(square).mtimeMs / 1000 : 0;
      if (mtB > lastRejectedTs && mtS > lastRejectedTs) ok('驳回涉及宣传图/素材：本地宣传图已在驳回后重新生成');
      else fail('驳回涉及宣传图/素材：本地宣传图未在驳回后更新，禁止直接提审');
    }
  } else ok('无历史审核驳回记录');

  console.log('\n== 4. 平台商店素材与本地素材一致性 ==');
  const mod = runCli(['app', 'get-module', '--dev-id', DEV_ID, '--app-id', APP_ID, '--data', '{"module_id":"assets-upload"}', '--json']);
  const fields = mod && mod.ok ? mod.data.result.fields : {};
  const checks = [['banner_4', banner, '16:9 宣传图'], ['square_promo_image', square, '1:1 宣传图']];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-selfcheck-'));
  try {
    for (const [fid, localFile, label] of checks) {
      const f = fields[fid];
      const url = f && f.current_value && f.current_value.url;
      if (!url) { fail(`平台 ${label} 未设置`); continue; }
      const remote = path.join(tmpDir, fid + '.png');
      execFileSync('curl', ['-fsSL', url, '-o', remote], { stdio: 'ignore' });
      if (fs.existsSync(localFile) && pixelEqual(localFile, remote)) ok(`平台 ${label} 与本地 ${path.basename(localFile)} 像素一致`);
      else fail(`平台 ${label} 与本地 ${path.basename(localFile)} 不一致（可能仍是旧素材或未保存）`);
    }
  } finally { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {} }

  console.log('\n== 5. 复核快照与服务端预检 ==');
  const isHistorical = (w) => w && w.code === 'AUDIT_REJECTED';
  const realWarnings = (warnings) => (warnings || []).filter(w => !isHistorical(w));
  const snap = runCli(['app', 'prepare-review-snapshot', '--dev-id', DEV_ID, '--app-id', APP_ID, '--json'], true);
  const snapWarn = snap && snap.ok && snap.data.result ? (snap.data.result.warnings || []) : null;
  if (snap && snap.ok && snap.data.result && snap.data.result.status === 'ready' && snapWarn && realWarnings(snapWarn).length === 0) {
    ok(`复核快照 ready（version_id=${snap.data.result.version_id}${(snapWarn || []).length ? '；仅保留历史审核提示 AUDIT_REJECTED' : ''}）`);
  } else fail('复核快照未 ready 或存在非历史 warnings：' + JSON.stringify(snap && (snap.data || snap.error)).slice(0, 300));
  const pre = runCli(['app', 'precheck-review', '--dev-id', DEV_ID, '--app-id', APP_ID, '--data', '{"release_schedule":{"kind":"immediate"}}', '--json'], true);
  const preWarn = pre && pre.ok && pre.data.result ? (pre.data.result.warnings || []) : null;
  const preBlock = pre && pre.ok && pre.data.result ? (pre.data.result.blockers || []) : null;
  const submittedOnly = preBlock && preBlock.length > 0 && preBlock.every(b => b && b.code === 'READ_ONLY') && pre.data.result.preaudit_status === 'passed';
  if (pre && pre.ok && pre.data.result && preBlock && preBlock.length === 0 && preWarn && realWarnings(preWarn).length === 0 && pre.data.result.preaudit_status === 'passed') {
    ok(`预检通过：blockers=[]、非历史 warnings=[]、preaudit_status=passed${(preWarn || []).length ? '（仅历史审核提示 AUDIT_REJECTED）' : ''}`);
  } else if (submittedOnly) {
    ok('当前版本已提交审核（READ_ONLY），preaudit_status=passed；无需重复提审');
  } else fail('预检未通过：' + JSON.stringify(pre && (pre.data || pre.error)).slice(0, 400));

  console.log('\n== 6. 包体与商店资料回读 ==');
  const pkg = runCli(['app', 'get-module', '--dev-id', DEV_ID, '--app-id', APP_ID, '--data', '{"module_id":"package"}', '--json'], true);
  const ad = pkg && pkg.ok ? pkg.data.result.fields.miniapp_ad_enabled : null;
  if (ad && String(ad.current_value) === 'true') ok('小游戏广告开关：开启'); else info('小游戏广告开关：' + JSON.stringify(ad && ad.current_value));
  const pkgs = runCli(['app', 'list-packages', '--dev-id', DEV_ID, '--app-id', APP_ID, '--json'], true);
  const bound = pkgs && pkgs.ok ? (pkgs.data.result.current_bindings || []) : [];
  if (bound.length) ok('主包位回读：' + JSON.stringify(bound));
  else fail('主包位未绑定');

  console.log('\n==== RELEASE SELF-CHECK ====');
  console.log(`pass=${passes.length} fail=${fails.length}`);
  if (fails.length) { console.log('FAILURES:\n - ' + fails.join('\n - ')); process.exitCode = 1; }
})().catch(e => { console.error('SELF-CHECK EXCEPTION', e.stack || e); process.exitCode = 1; });
