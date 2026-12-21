#!/usr/bin/env node
/*
 * 生成 TapTap 商店版（无广告、无 Mock 测试 UI）H5 发布包：
 *   release/taptap-store/ashen-vow/            <- 单层游戏目录（zip 根只有 ashen-vow/）
 *   release/taptap-store/ashen-vow-h5-store.zip
 *
 * 与开发版共享全部玩法代码；通过 window.AV_STORE_RELEASE=true 打开商店模式：
 *   - 无同意弹窗、无广告服务初始化、无广告复活/守护按钮；
 *   - 死亡后只能“放弃并回祭坛”；
 *   - 隐私说明改为“单机离线、无广告、无内购、不收集个人信息”；
 *   - 设置隐藏测试广告模拟；标题/教学/结算/统计移除广告文案；
 *   - main.js 不再暴露 window.AshenVow 调试句柄（除非测试时另行注入 AV_STORE_RELEASE_QA）。
 *
 * 用法：node scripts/build-store-package.js
 */
'use strict';

// 【已冻结】release/taptap-store/ 为已提审归档（package 908896），禁止重建/覆盖。
if (!process.env.ALLOW_FROZEN_STORE_REBUILD) {
  console.error('已冻结：scripts/build-store-package.js 仅用于历史归档参考，禁止重建 release/taptap-store/。');
  console.error('v1.1 候选包请使用：node scripts/build-taptap-v1.1-package.js（输出 release/taptap-v1.1/）。');
  process.exit(1);
}
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'release', 'taptap-store');
const STAGE = path.join(OUT_ROOT, 'ashen-vow');
const ZIP = path.join(OUT_ROOT, 'ashen-vow-h5-store.zip');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name), d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
function replaceOnce(s, old, nw, label) {
  if (!s.includes(old)) throw new Error('缺少替换目标：' + label);
  return s.replace(old, nw);
}

fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(STAGE, 'index.html'));
copyDir(path.join(ROOT, 'css'), path.join(STAGE, 'css'));
copyDir(path.join(ROOT, 'src'), path.join(STAGE, 'src'));
fs.writeFileSync(path.join(STAGE, 'README.txt'), [
  '余火誓约 EMBER VOW — TapTap 商店版（无广告）',
  '',
  '本目录为 TapTap H5 商店发布包：单机离线、无广告、无内购、无账号、无联网请求、不收集个人信息。',
  '入口：index.html（横屏）。进度与设置仅保存在本机浏览器 localStorage。',
  '本包不包含广告 SDK 或广告入口；后续如接入真实 TapTap 广告，会另行发布版本并更新隐私说明。',
  ''
].join('\n'));

let html = fs.readFileSync(path.join(STAGE, 'index.html'), 'utf8');

// 1) 打开商店模式（必须在所有业务脚本执行前）
html = replaceOnce(
  html,
  '  <link rel="stylesheet" href="css/style.css">',
  '  <script>window.AV_STORE_RELEASE = true; document.documentElement.classList.add(\'store-release\');</script>\n  <link rel="stylesheet" href="css/style.css">',
  'store flag'
);

// 1b) 标题卖点里含“观看广告复活”，必须在全局替换前处理

// 2) 全站隐私/广告措辞（隐藏的同意弹窗与隐私面板之后会整块替换）
html = html.replace(/隐私与广告/g, '隐私说明');
html = html.replace(/PRIVACY &amp; ADS/g, 'PRIVACY &amp; DATA');
html = html.replace(/首次隐私与广告同意/g, '首次进入说明（商店版不显示）');
html = html.replace(/观看广告复活/g, '（当前版本未开放）');
html = html.replace(/观看广告 · 守护余火/g, '（当前版本未开放）');

// 3) 标题 / 教学 / 殿堂 / 祭坛等静态文案
html = replaceOnce(html, '<p id="save-summary" class="save-summary">本地存档 · 无后端 · 无强制广告</p>', '<p id="save-summary" class="save-summary">本地存档 · 无后端 · 无广告 · 无内购</p>', 'save-summary');
html = replaceOnce(html, '<span>横屏游玩 · 单机 · 本地存档 · 无强制广告 · 当前广告为本地测试占位</span>', '<span>横屏游玩 · 单机 · 本地存档 · 无广告 · 无内购</span>', 'title footer');
html = replaceOnce(html, '<p class="death-foot">不看广告不会受到额外惩罚 · 每个祭坛周期最多 1 次复活 · 每场 Boss 战最多 1 次 · 每次旅程最多 2 次 · 广告冷却 180 秒</p>', '<p class="death-foot">死亡后余火会留在倒下的地方，可再次前往回收 · 单机离线、无广告、无内购</p>', 'death foot');
html = replaceOnce(html, '<p class="panel-foot">所有技能与被动只通过游戏内里程碑、成就、强敌、Boss 与挑战解锁；广告不出售永久技能或数值。</p>', '<p class="panel-foot">所有技能与被动只通过游戏内里程碑、成就、强敌、Boss 与挑战解锁。</p>', 'codex foot');
html = replaceOnce(html, '<p class="panel-note">休息会重置普通敌人与当前祭坛的广告复活周期次数；不会补回已花费的余火，也不会重置本次旅程的广告复活总次数。</p>', '<p class="panel-note">休息会重置普通敌人与当前祭坛的战斗进度；不会补回已花费的余火。</p>', 'bonfire note');

// 4) 设置：隐藏的测试广告行也改成中性说明（row 本身由 .store-release CSS 隐藏）
html = replaceOnce(html, '<span><b>本地测试广告模拟</b><small>仅当前 Mock 广告占位生效，用于验证失败/取消降级</small></span>', '<span><b>广告</b><small>当前版本无广告</small></span>', 'setting ad label');
html = html.replace(/aria-label="本地测试广告模拟模式"/g, 'aria-label="广告设置（当前版本无广告）"');

// 5) 隐私面板整块替换（保留 JS 需要的元素 id；广告按钮/指标区加 ad-only 由 CSS 隐藏）
{
  const start = html.indexOf('<div class="privacy-grid">');
  const endMark = '  <!-- ===================== 祭坛';
  const end = html.indexOf(endMark, start);
  if (start < 0 || end < 0) throw new Error('找不到隐私面板边界');
  const newBlock = `    <div class="privacy-grid">
      <div class="privacy-copy">
        <h3>我们收集什么？</h3>
        <p>《余火誓约》是纯前端单机离线游戏：<b>没有账号、没有后端、没有任何网络上传，也不接入广告或统计 SDK</b>。游戏进度与设置只保存在当前浏览器的 localStorage 中。</p>
        <h3>数据与权限</h3>
        <ul>
          <li>不收集姓名、手机号、设备标识、位置等个人信息，也不需要输入任何账号信息。</li>
          <li>不发起网络请求，不加载第三方广告、统计或社交 SDK。</li>
          <li>进度与设置仅保存在本机；可在“设置 → 清除本地存档”一键删除。</li>
          <li>当前版本无广告、无内购、无付费内容；所有技能与成就只能通过游戏内游玩解锁。</li>
        </ul>
        <h3>你的选择</h3>
        <p>本版本无需同意广告即可完整游玩与通关。若未来版本新增联网、广告或统计功能，会在更新前修订本说明并重新征得同意。</p>
        <p class="privacy-status" id="privacy-status">当前版本：单机离线，无广告、无内购、不收集个人信息。</p>
        <div class="panel-actions ad-only">
          <button id="btn-privacy-enable" class="btn btn-ghost" type="button">（当前版本无广告）</button>
          <button id="btn-privacy-disable" class="btn btn-ghost" type="button">（当前版本无广告）</button>
        </div>
      </div>
      <aside class="metrics-card ad-only">
        <h3>本地数据</h3>
        <div id="ad-metrics" class="ad-metrics"></div>
      </aside>
    </div>
    </div>
  </section>

`;
  html = html.slice(0, start) + newBlock + html.slice(end);
}

// 6) 首次进入弹窗（商店版不会显示；保留 DOM 供脚本缓存，但内容改为不含广告的本地说明）
{
  const start = html.indexOf('<div id="modal-consent"');
  const end = html.indexOf('  <div id="toast-stack"', start);
  if (start < 0 || end < 0) throw new Error('找不到 consent 弹窗边界');
  const newModal = `<div id="modal-consent" class="overlay-screen consent-screen is-hidden" role="dialog" aria-modal="true" aria-labelledby="consent-title">
    <div class="panel consent-panel">
      <p class="kicker">BEFORE YOU ENTER</p>
      <h2 id="consent-title" class="panel-title">隐私说明</h2>
      <p class="panel-desc">本游戏为单机离线版本：不收集个人信息、不联网、无广告、无内购。</p>
      <div class="consent-actions">
        <button id="btn-consent-yes" class="btn btn-primary" type="button"><span class="btn-main">开始游戏</span></button>
        <button id="btn-consent-no" class="btn btn-ghost" type="button"><span class="btn-main">开始游戏</span></button>
      </div>
    </div>
  </div>

`;
  html = html.slice(0, start) + newModal + html.slice(end);
}

// 7) 静态注释/标签：去掉仍可见的广告/测试广告字样（仅商店版拷贝；不影响开发源码）
html = html.replace(/<!-- ===================== 隐私与广告 ===================== -->/g, '<!-- ===================== 隐私说明 ===================== -->');
html = html.replace(/<!-- ===================== 首次隐私与广告同意 ===================== -->/g, '<!-- ===================== 首次进入说明（商店版不显示） ===================== -->');
fs.writeFileSync(path.join(STAGE, 'index.html'), html);

// 8) 打包：zip 根只有 ashen-vow/ 目录（TapTap H5 预检要求）
fs.rmSync(ZIP, { force: true });
execFileSync('zip', ['-qr', ZIP, 'ashen-vow'], { cwd: OUT_ROOT });
const buf = fs.readFileSync(ZIP);
const sha = crypto.createHash('sha256').update(buf).digest('hex');
const report = {
  generatedAt: new Date().toISOString(),
  stage: path.relative(ROOT, STAGE),
  zip: path.relative(ROOT, ZIP),
  zipBytes: buf.length,
  sha256: sha,
  topLevel: ['ashen-vow/'],
  entry: 'ashen-vow/index.html'
};
fs.writeFileSync(path.join(OUT_ROOT, 'build-info.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
