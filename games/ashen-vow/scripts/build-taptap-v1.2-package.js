#!/usr/bin/env node
/*
 * 生成《余火誓约》v1.2 TapTap 候选包（真实激励视频版，不含 Mock / 测试开关 / 调试后门）：
 *   release/taptap-v1.2/ashen-vow/                 单层游戏目录
 *   release/taptap-v1.2/ashen-vow-h5-v1.2.zip      zip 根只有 ashen-vow/
 *   release/taptap-v1.2/build-info.json            sha256 / 大小 / 文件数 / 排除清单
 *   release/taptap-v1.2/README.md                  候选包说明与未验证边界
 * 用法：node scripts/build-taptap-v1.2-package.js [--check-archive] [--no-zip]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'release', 'taptap-v1.2');
const STAGE = path.join(OUT_ROOT, 'ashen-vow');
const ZIP_DEFAULT = 'ashen-vow-h5-v1.2.zip';
const OLD_ARCHIVE_ZIP = path.join(ROOT, 'release', 'taptap-store', 'ashen-vow-h5-store.zip');
const OLD_ARCHIVE_SHA = '95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962';
const V11_ARCHIVE_ZIP = path.join(ROOT, 'release', 'taptap-v1.1', 'ashen-vow-h5-v1.1.zip');
const V11_ARCHIVE_SHA = 'e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72';
const EXCLUDED = ['src/core/mock-ad.js'];

const args = process.argv.slice(2);
const argVal = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const zipName = argVal('--zip-name', ZIP_DEFAULT);
const ZIP = path.join(OUT_ROOT, zipName);
const noZip = args.includes('--no-zip');

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function checkArchive() {
  if (!fs.existsSync(V11_ARCHIVE_ZIP)) throw new Error('v1.1 归档缺失：' + V11_ARCHIVE_ZIP);
  const got11 = sha256File(V11_ARCHIVE_ZIP);
  if (got11 !== V11_ARCHIVE_SHA) throw new Error('v1.1 归档被改动！zip sha256=' + got11 + '，期望 ' + V11_ARCHIVE_SHA);
  if (!fs.existsSync(OLD_ARCHIVE_ZIP)) throw new Error('旧归档缺失：' + OLD_ARCHIVE_ZIP);
  const got = sha256File(OLD_ARCHIVE_ZIP);
  if (got !== OLD_ARCHIVE_SHA) throw new Error('旧归档被改动！zip sha256=' + got + '，期望 ' + OLD_ARCHIVE_SHA);
  return {
    v11: { path: path.relative(ROOT, V11_ARCHIVE_ZIP), sha256: got11, unchanged: true },
    path: path.relative(ROOT, OLD_ARCHIVE_ZIP), sha256: got, unchanged: true
  };
}
function copyDir(src, dst, relRoot) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const rel = path.posix.join(relRoot || '', ent.name);
    if (EXCLUDED.includes(rel)) continue;
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d, rel);
    else fs.copyFileSync(s, d);
  }
}
function walk(dir, base, out) {
  out = out || [];
  base = base || dir;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}
function replaceOnce(s, old, nw, label) {
  if (!s.includes(old)) throw new Error('缺少替换目标：' + label);
  return s.replace(old, nw);
}

// 先校验旧归档未被改动（只读）
const archive = checkArchive();

fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// 1) 商店模式标志（在 CSS 与所有业务脚本前）
html = replaceOnce(
  html,
  '  <link rel="stylesheet" href="css/style.css">',
  '  <script>window.AV_STORE_RELEASE = true; document.documentElement.classList.add(\'store-release\');</script>\n  <link rel="stylesheet" href="css/style.css">',
  'store flag'
);
// 2) 移除 mock-ad.js 脚本引用（商店包不包含该文件）
html = html.replace(/[ \t]*<script src="src\/core\/mock-ad\.js"><\/script>\n?/g, '');
// 3) 整段移除开发/测试用「本地测试广告模拟」设置行
const modeStart = html.indexOf('<div class="setting-row setting-row-select" id="setting-ad-mode-wrap">');
if (modeStart < 0) throw new Error('找不到 setting-ad-mode-wrap');
const modeEnd = html.indexOf('</div>', modeStart);
if (modeEnd < 0) throw new Error('setting-ad-mode-wrap 边界异常');
const modeLineStart = html.lastIndexOf('\n', modeStart) + 1;
html = html.slice(0, modeLineStart) + html.slice(modeEnd + '</div>\n'.length);
fs.writeFileSync(path.join(STAGE, 'index.html'), html);

// 4) 复制 css / src（剔除 mock-ad.js）
fs.mkdirSync(path.join(STAGE, 'css'), { recursive: true });
fs.mkdirSync(path.join(STAGE, 'src'), { recursive: true });
for (const ent of fs.readdirSync(path.join(ROOT, 'css'), { withFileTypes: true })) {
  if (ent.isFile()) fs.copyFileSync(path.join(ROOT, 'css', ent.name), path.join(STAGE, 'css', ent.name));
}
copyDir(path.join(ROOT, 'src'), path.join(STAGE, 'src'), 'src');
// 4b) 剔除开发构建专用代码块（BUILD:DEV-START ... BUILD:DEV-END）
(function stripDevBlocks(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) { stripDevBlocks(p); continue; }
    if (!/\.js$/.test(ent.name)) continue;
    const txt = fs.readFileSync(p, 'utf8');
    const out = txt.replace(/^[ \t]*\/\* BUILD:DEV-START \*\/[\s\S]*?^[ \t]*\/\* BUILD:DEV-END \*\/[ \t]*\r?\n/gm, '');
    if (out !== txt) fs.writeFileSync(p, out);
  }
})(path.join(STAGE, 'src'));

// 5) main.js：商店包不暴露调试句柄、不保留 QA 逃逸口
const mainPath = path.join(STAGE, 'src', 'main.js');
let mainSrc = fs.readFileSync(mainPath, 'utf8');
mainSrc = mainSrc.replace(/QA\/调试句柄 (?:window|global)\.AshenVow（[^）]*）。/, '（商店候选包不暴露调试句柄）。');
mainSrc = mainSrc.replace(/(?:window|global)\.AshenVow/g, '__AV_DEV_HANDLE__');
mainSrc = mainSrc.replace(/^[^\n]*__AV_DEV_HANDLE__\s*=\s*app;[^\n]*$/gm, '      /* 商店候选包：不暴露调试句柄 */');
mainSrc = mainSrc.replace(/AV_STORE_RELEASE_QA/g, 'AV_STORE_RELEASE_DISABLED');
fs.writeFileSync(mainPath, mainSrc);

// 6) 商店构建 README
fs.writeFileSync(path.join(STAGE, 'README.txt'), [
  '余火誓约 EMBER VOW — TapTap H5 v1.2 候选包（含 TapTap 平台激励视频）',
  '',
  '入口：index.html（横屏）。单机离线核心玩法、本地存档，无账号、无内购。',
  '激励视频仅使用 TapTap 宿主注入的 window.tap 提供的激励视频能力；仅在用户同意并主动点击广告入口时由平台加载展示，完整观看后发放游戏内奖励；无宿主或未同意时广告入口隐藏，可完整游玩与通关。',
  '本包不包含开发/测试用广告模拟组件、测试开关或调试句柄；所有技能/被动/成就仅通过游戏内解锁。',
  '隐私政策 v1.1（含 v1.2 本地数据与签到/活动与广告解耦说明）见游戏内「隐私与广告」面板。'
].join('\n') + '\n');

// 7) 静态门禁：禁止残留/违禁文案与测试后门
const forbidden = [
  /MockAdService/, /mock-ad/, /本地测试/, /测试占位/, /测试广告/, /AV_STORE_RELEASE_QA/,
  /__AV_DEV_HANDLE__\s*=\s*app/, /window\.AshenVow/, /10\s*秒/, /免费领取/, /点击即得/,
  /setting-ad-mode/, /addEventListener\('change'[^)]*setting-ad-mode/
];
const files = walk(STAGE);
const violations = [];
for (const rel of files) {
  const text = fs.readFileSync(path.join(STAGE, rel), 'utf8');
  for (const re of forbidden) {
    if (re.test(text)) violations.push(rel + ' 命中 ' + re);
  }
}
if (violations.length) {
  throw new Error('商店候选包静态检查失败：\n - ' + violations.join('\n - '));
}
if (files.some(f => f.includes('mock-ad'))) throw new Error('商店候选包仍包含 mock-ad 文件');

// 8) 打包（zip 根只有 ashen-vow/）
let zipInfo = null;
if (!noZip) {
  fs.rmSync(ZIP, { force: true });
  execFileSync('zip', ['-qr', ZIP, 'ashen-vow'], { cwd: OUT_ROOT });
  const buf = fs.readFileSync(ZIP);
  zipInfo = {
    file: path.relative(ROOT, ZIP),
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex')
  };
}
const report = {
  generatedAt: new Date().toISOString(),
  version: 'v1.2',
  mode: 'store-candidate-real-ads',
  stage: path.relative(ROOT, STAGE),
  fileCount: files.length,
  files,
  excluded: EXCLUDED,
  zip: zipInfo,
  oldArchive: archive,
  entry: 'ashen-vow/index.html'
};
fs.writeFileSync(path.join(OUT_ROOT, 'build-info.json'), JSON.stringify(report, null, 2) + '\n');

// 候选 README
fs.writeFileSync(path.join(OUT_ROOT, 'README.md'), [
  '# 《余火誓约》v1.2 TapTap 候选包（local 构建，未上传/未提审）',
  '',
  '- 生成时间：' + report.generatedAt,
  '- Stage：`ashen-vow/`（' + files.length + ' 个文件）；入口 `ashen-vow/index.html`',
  zipInfo ? '- Zip：`' + zipName + '`（' + zipInfo.bytes + ' B，SHA-256 `' + zipInfo.sha256 + '`）' : '- Zip：未生成（--no-zip）',
  '- 排除：`' + EXCLUDED.join('`, `') + '`（开发/测试广告模拟组件）',
  '- 模式：商店候选包（`window.AV_STORE_RELEASE=true`）——仅使用真实 `window.tap` 激励视频；保留同意弹窗/隐私面板/广告入口；无测试开关；不暴露调试句柄；无 QA 逃逸口',
  '- 无宿主降级：`window.tap` 缺失时三入口隐藏、0 请求、可完整无广告游玩',
  '- v1.1 归档：`' + archive.v11.path + '` 未改动，SHA-256 `' + archive.v11.sha256 + '`'
  ,'- 旧归档：`' + archive.path + '` 未改动，SHA-256 `' + archive.sha256 + '`',
  '- 构建：`node scripts/build-taptap-v1.2-package.js --check-archive`',
  '- 验证：`node tests/e2e/store-v12-smoke.js`（本地静态/无宿主/fake window.tap 冒烟）',
  '- 未验证边界：真实 TapTap 宿主填充/时长/onClose/onError/平台广告能力开通需真机与平台侧联调（本轮不上传、不提审）',
  ''
].join('\n'));

console.log(JSON.stringify({
  stage: report.stage, fileCount: files.length, excluded: EXCLUDED,
  zip: zipInfo, oldArchive: archive
}, null, 2));
