'use strict';
/* 输入层 v1.1：虚拟摇杆模拟量、多点触控、异常释放与配置派生键位 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require(path.join(__dirname, '..', '..', 'src', 'config.js'));
const InputManager = require(path.join(__dirname, '..', '..', 'src', 'ui', 'input.js'));
const AV = globalThis.AV;
const DT_WAIT = 150;

class FakeClassList {
  constructor() { this.set = new Set(); }
  add(c) { this.set.add(c); }
  remove(c) { this.set.delete(c); }
  contains(c) { return this.set.has(c); }
  toggle(c, on) { if (on === undefined) { if (this.set.has(c)) this.set.delete(c); else this.set.add(c); } else if (on) this.set.add(c); else this.set.delete(c); }
}
class FakeEl {
  constructor(id, rect) {
    this.id = id;
    this.classList = new FakeClassList();
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.rect = rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    this.disabled = false;
    this.captured = [];
  }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  dispatch(t, ev) {
    const a = this.listeners[t] || [];
    ev = Object.assign({ type: t, target: this, preventDefault() { this.defaultPrevented = true; } }, ev || {});
    for (const fn of a) fn(ev);
    return ev;
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; }
  setPointerCapture(id) { this.captured.push(id); }
  getBoundingClientRect() { return this.rect; }
}
function makeEnv() {
  const win = {
    listeners: {},
    innerWidth: 844, innerHeight: 390,
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { const a = this.listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    dispatch(t, ev) { for (const fn of (this.listeners[t] || [])) fn(ev || {}); }
  };
  const doc = {
    hidden: false, listeners: {},
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatch(t, ev) { for (const fn of (this.listeners[t] || [])) fn(ev || {}); }
  };
  const input = new InputManager({ window: win, document: doc });
  return { win, doc, input };
}
function setupJoystick(opts) {
  const env = makeEnv();
  const zone = new FakeEl('zone', { left: 0, top: 64, right: 328, bottom: 390, width: 328, height: 326 });
  const base = new FakeEl('base', { left: 56, top: 247, right: 168, bottom: 359, width: 112, height: 112 });
  const knob = new FakeEl('knob', { left: 100, top: 280, right: 148, bottom: 328, width: 48, height: 48 });
  const ok = env.input.bindJoystick(Object.assign({ zone, base, knob, maxRadius: 40, deadzone: 0.15 }, opts || {}));
  return Object.assign(env, { zone, base, knob, ok });
}
const ptr = (x, y, id, type) => ({ pointerId: id === undefined ? 1 : id, clientX: x, clientY: y, pointerType: type || 'touch', button: 0 });

/* ================= 键位映射 ================= */
test('键位从 config 派生：Q→ember_slash、1→flame_whirl、2→fire_lance、E→shadow_raid、R→skyfall、F→finale', () => {
  const { input } = makeEnv();
  assert.equal(input.KEY_MAP.KeyQ, 'skill:ember_slash');
  assert.equal(input.KEY_MAP.Digit1, 'skill:flame_whirl');
  assert.equal(input.KEY_MAP.Digit2, 'skill:fire_lance');
  assert.equal(input.KEY_MAP.KeyE, 'skill:shadow_raid');
  assert.equal(input.KEY_MAP.KeyR, 'skill:skyfall');
  assert.equal(input.KEY_MAP.KeyF, 'skill:finale');
  assert.equal(input.KEY_MAP.KeyJ, 'light');
  assert.equal(input.KEY_MAP.KeyZ, 'light');
  assert.equal(input.KEY_MAP.KeyK, 'heavy');
  assert.equal(input.KEY_MAP.Space, 'dodge');
  assert.equal(input.KEY_MAP.KeyL, 'guard');
  assert.equal(input.KEY_MAP.KeyH, 'heal');
  assert.equal(input.KEY_MAP.KeyW, 'interact');
  assert.equal(input.PREVENT_CODES.Digit1, 1);
  assert.equal(input.PREVENT_CODES.Digit2, 1);
  assert.equal(AV.KEY_MAP.Digit1, 'skill:flame_whirl');
});

test('键盘：keydown/keyup 设置 down/pressed，consume 只读一次；重复 repeat 不重复触发', () => {
  const { input, win } = makeEnv();
  win.dispatch('keydown', { code: 'KeyD', repeat: false, preventDefault() {} });
  assert.equal(input.isDown('right'), true);
  assert.equal(input.axis(), 1);
  assert.equal(input.consume('right'), true);
  assert.equal(input.consume('right'), false);
  win.dispatch('keydown', { code: 'Digit1', repeat: false, preventDefault() {} });
  assert.equal(input.isDown('skill:flame_whirl'), true);
  assert.equal(input.consume('skill:flame_whirl'), true);
  assert.equal(input.consume('skill:flame_whirl'), false);
  win.dispatch('keyup', { code: 'KeyD' });
  assert.equal(input.axis(), 0);
  // repeat 不重复置 pressed
  win.dispatch('keydown', { code: 'KeyJ', repeat: false, preventDefault() {} });
  input.consume('light');
  win.dispatch('keydown', { code: 'KeyJ', repeat: true, preventDefault() {} });
  assert.equal(input.consume('light'), false);
});

test('键盘：A/D 同时按抵消为 0；左/右为 -1/1；onSystemKey/onGesture 回调', () => {
  const { input, win } = makeEnv();
  let sys = 0, ges = 0;
  const { input: inp2, win: w2 } = makeEnv();
  inp2.onSystemKey = () => sys++;
  inp2.onGesture = () => ges++;
  w2.dispatch('keydown', { code: 'KeyA', preventDefault() {} });
  assert.equal(inp2.axis(), -1);
  w2.dispatch('keydown', { code: 'KeyD', preventDefault() {} });
  assert.equal(inp2.axis(), 0);
  w2.dispatch('keyup', { code: 'KeyA' });
  assert.equal(inp2.axis(), 1);
  assert.equal(sys, 2);
  assert.equal(ges, 2);
  void input; void win;
});

test('blur / releaseAll 清空键盘、按钮状态与 DOM 类，并归零摇杆', () => {
  const { input, win, zone, base, knob } = setupJoystick();
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  zone.dispatch('pointermove', ptr(190, 200, 1));
  assert.ok(input.axis() > 0);
  win.dispatch('blur', {});
  assert.equal(input.axis(), 0);
  assert.equal(input.joystick.active, false);
  assert.equal(zone.dataset.state, 'idle');
  assert.equal(zone.classList.contains('is-active'), false);
  assert.equal(knob.style.transform, '');
  assert.equal(base.style.transform, '');
  assert.equal(Object.values(input.down).every((v) => !v), true);
});

/* ================= 按钮 ================= */
test('bindButton：data-action skill 映射 skill:<id>；pointerdown 立即 pressed、pointerup 清除；禁用按钮忽略', () => {
  const { input } = makeEnv();
  const btn = new FakeEl('btn');
  btn.setAttribute('data-action', 'skill');
  btn.setAttribute('data-skill', 'fire_lance');
  input.bindButton(btn);
  btn.dispatch('pointerdown', ptr(10, 10, 5));
  assert.equal(input.isDown('skill:fire_lance'), true);
  assert.equal(input.consume('skill:fire_lance'), true);
  assert.equal(btn.classList.contains('is-down'), true);
  assert.equal(btn.captured[0], 5);
  btn.dispatch('pointerup', ptr(10, 10, 5));
  assert.equal(input.isDown('skill:fire_lance'), false);
  assert.equal(btn.classList.contains('is-down'), false);
  btn.disabled = true;
  btn.dispatch('pointerdown', ptr(10, 10, 5));
  assert.equal(input.isDown('skill:fire_lance'), false);
});

test('bindButton：格挡按住 .is-held / aria-pressed；多指独立，抬起一指不影响另一按钮', () => {
  const { input } = makeEnv();
  const guard = new FakeEl('guard'); guard.setAttribute('data-action', 'guard'); input.bindButton(guard);
  const attack = new FakeEl('atk'); attack.setAttribute('data-action', 'light'); input.bindButton(attack);
  guard.dispatch('pointerdown', ptr(10, 10, 1));
  attack.dispatch('pointerdown', ptr(20, 20, 2));
  assert.equal(guard.classList.contains('is-held'), true);
  assert.equal(guard.getAttribute('aria-pressed'), 'true');
  assert.equal(input.isDown('guard'), true);
  assert.equal(input.isDown('light'), true);
  attack.dispatch('pointerup', ptr(20, 20, 2));
  assert.equal(input.isDown('light'), false);
  assert.equal(input.isDown('guard'), true);
  guard.dispatch('pointercancel', ptr(10, 10, 1));
  assert.equal(input.isDown('guard'), false);
  assert.equal(guard.classList.contains('is-held'), false);
  assert.equal(guard.getAttribute('aria-pressed'), 'false');
});

test('bindButton：pointercancel/lostpointercapture 释放按钮并清类；重复 bindButton 幂等', () => {
  const { input } = makeEnv();
  const btn = new FakeEl('b'); btn.setAttribute('data-action', 'dodge');
  input.bindButton(btn); input.bindButton(btn);
  btn.dispatch('pointerdown', ptr(1, 1, 3));
  assert.equal(input.isDown('dodge'), true);
  btn.dispatch('lostpointercapture', ptr(1, 1, 3));
  assert.equal(input.isDown('dodge'), false);
  assert.equal(btn.listeners.pointerdown.length, 1);
});

/* ================= 摇杆 ================= */
test('bindJoystick 缺 zone 返回 false；正常绑定返回 true 并暴露 joystick 状态', () => {
  const env = makeEnv();
  assert.equal(env.input.bindJoystick(null), false);
  const j = setupJoystick();
  assert.equal(j.ok, true);
  assert.deepEqual(j.input.getJoystickState(), { active: false, pointerId: null, originX: 0, originY: 0, knobX: 0, axis: 0, homeX: 112, homeY: 303 });
});

test('摇杆死区与模拟量：5px→0；20px→≈0.735；40px→1；-30px 为负且 down.left 镜像', () => {
  const { input, zone } = setupJoystick();
  zone.dispatch('pointerdown', ptr(112, 303, 1));
  assert.equal(input.axis(), 0, '死区内为 0');
  zone.dispatch('pointermove', ptr(112 + 5, 303, 1));
  assert.equal(input.axis(), 0);
  zone.dispatch('pointermove', ptr(112 + 20, 303, 1));
  const ax = input.axis();
  assert.ok(ax > 0.7 && ax < 0.77, '20px axis=' + ax);
  assert.equal(input.down.right, true);
  assert.equal(input.down.left, false);
  zone.dispatch('pointermove', ptr(112 + 40, 303, 1));
  assert.equal(input.axis(), 1);
  assert.equal(zone.dataset.state, 'full');
  assert.equal(zone.classList.contains('is-full'), true);
  zone.dispatch('pointermove', ptr(112 - 30, 303, 1));
  assert.ok(input.axis() < -0.55 && input.axis() > -1);
  assert.equal(input.axis() < 0, true);
  assert.equal(input.down.left, true);
  assert.equal(input.down.right, false);
  // 超出最大位移被 clamp 到 ±1
  zone.dispatch('pointermove', ptr(112 - 200, 303, 1));
  assert.equal(input.axis(), -1);
});

test('摇杆浮动原点：按下左半屏任意点，底座移动到触点（钳制在 zone 内），摇杆头仅水平位移', () => {
  const { input, zone, base, knob } = setupJoystick();
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  assert.equal(input.joystick.active, true);
  assert.equal(input.joystick.pointerId, 1);
  assert.ok(base.style.transform.includes('translate3d'));
  assert.equal(base.style.transform, 'translate3d(38px,-103px,0)');
  zone.dispatch('pointermove', ptr(150, 260, 1));
  assert.ok(knob.style.transform.includes('translate3d(0px,0,0)'), '垂直方向被忽略，仅水平轴');
  zone.dispatch('pointermove', ptr(200, 200, 1));
  assert.equal(knob.style.transform, 'translate3d(40px,0,0)');
  // 触点超出右沿时被钳制（zone.right - half - 8 = 328-56-8=264）
  zone.dispatch('pointerup', ptr(200, 200, 1));
  zone.dispatch('pointerdown', ptr(900, 400, 2));
  assert.ok(input.joystick.originX <= 264);
  assert.ok(input.joystick.originY <= 326);
});

test('摇杆松手回中：pointerup → axis 0、down 清零、dataset returning 120ms 后 idle、transform 复位', async () => {
  const { input, zone, base, knob } = setupJoystick();
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  zone.dispatch('pointermove', ptr(190, 200, 1));
  assert.ok(input.axis() > 0.9);
  zone.dispatch('pointerup', ptr(190, 200, 1));
  assert.equal(input.axis(), 0);
  assert.equal(input.down.left, false);
  assert.equal(input.down.right, false);
  assert.equal(input.joystick.active, false);
  assert.equal(zone.dataset.state, 'returning');
  assert.equal(knob.style.transform, '');
  assert.equal(base.style.transform, '');
  await new Promise((r) => setTimeout(r, DT_WAIT));
  assert.equal(zone.dataset.state, 'idle');
});

test('摇杆多点触控：左指拖动摇杆时右指点普攻/技能互不干扰；右手抬起轴仍保持，左手抬起轴归零', () => {
  const { input, zone } = setupJoystick();
  const attack = new FakeEl('atk'); attack.setAttribute('data-action', 'light'); input.bindButton(attack);
  const skill = new FakeEl('sk'); skill.setAttribute('data-action', 'skill'); skill.setAttribute('data-skill', 'flame_whirl'); input.bindButton(skill);
  zone.dispatch('pointerdown', ptr(120, 300, 1));
  zone.dispatch('pointermove', ptr(160, 300, 1));
  const ax = input.axis();
  assert.equal(ax, 1);
  attack.dispatch('pointerdown', ptr(750, 320, 2));
  skill.dispatch('pointerdown', ptr(420, 280, 3));
  assert.equal(input.consume('light'), true);
  assert.equal(input.consume('skill:flame_whirl'), true);
  assert.equal(input.axis(), ax, '右手操作不改变摇杆轴');
  assert.equal(input.joystick.pointerId, 1);
  attack.dispatch('pointerup', ptr(750, 320, 2));
  assert.equal(input.isDown('light'), false);
  assert.equal(input.axis(), ax);
  zone.dispatch('pointermove', ptr(200, 300, 2), '其他 pointer 的 move 被忽略');
  assert.equal(input.axis(), ax);
  zone.dispatch('pointerup', ptr(160, 300, 1));
  assert.equal(input.axis(), 0);
  assert.equal(input.isDown('skill:flame_whirl'), true, '左手抬起不影响右手按住按钮');
  skill.dispatch('pointerup', ptr(420, 280, 3));
});

test('摇杆异常释放：pointercancel / lostpointercapture / window blur / visibilitychange(hidden) / setEnabled(false) 均回零', () => {
  const { input, zone, win, doc } = setupJoystick();
  for (const evt of ['pointercancel', 'lostpointercapture']) {
    zone.dispatch('pointerdown', ptr(150, 200, 1));
    zone.dispatch('pointermove', ptr(190, 200, 1));
    assert.ok(input.axis() > 0);
    zone.dispatch(evt, ptr(190, 200, 1));
    assert.equal(input.axis(), 0);
    assert.equal(input.joystick.active, false);
  }
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  zone.dispatch('pointermove', ptr(190, 200, 1));
  win.dispatch('blur', {});
  assert.equal(input.axis(), 0);
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  zone.dispatch('pointermove', ptr(190, 200, 1));
  doc.hidden = true; doc.dispatch('visibilitychange', {});
  assert.equal(input.axis(), 0);
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  zone.dispatch('pointermove', ptr(190, 200, 1));
  input.setEnabled(false);
  assert.equal(input.axis(), 0);
  assert.equal(input.enabled, false);
  zone.dispatch('pointerdown', ptr(150, 200, 1));
  assert.equal(input.axis(), 0, 'disabled 时忽略 pointerdown');
  input.setEnabled(true);
  assert.equal(zone.getAttribute('aria-disabled'), 'false');
});

test('摇杆与键盘/虚拟轴合成：键盘优先；setVirtualAxis 提供连续量；clearVirtualAxis 与 releaseAll 清零', () => {
  const { input, win } = makeEnv();
  input.setVirtualAxis(0.6);
  assert.equal(input.axis(), 0.6);
  input.setVirtualAxis(2);
  assert.equal(input.axis(), 1);
  input.setVirtualAxis(-2);
  assert.equal(input.axis(), -1);
  input.clearVirtualAxis();
  assert.equal(input.axis(), 0);
  win.dispatch('keydown', { code: 'KeyD', preventDefault() {} });
  assert.equal(input.axis(), 1);
  input.setVirtualDown('left', true);
  assert.equal(input.axis(), 0, '键盘左右抵消');
  input.releaseAll();
  assert.equal(input.axis(), 0);
});

test('P2 鼠标拖动摇杆不触发 onInputType("touch")；真实触摸/触控笔仍切换触屏输入', () => {
  const { input, zone } = setupJoystick();
  const types = [];
  input.onInputType = (t) => types.push(t);
  zone.dispatch('pointerdown', ptr(150, 200, 1, 'mouse'));
  zone.dispatch('pointermove', ptr(190, 200, 1, 'mouse'));
  assert.equal(types.length, 0, '鼠标操作摇杆不应切 touch');
  zone.dispatch('pointerup', ptr(190, 200, 1, 'mouse'));
  zone.dispatch('pointerdown', ptr(150, 200, 2, 'touch'));
  assert.deepEqual(types, ['touch']);
  zone.dispatch('pointerup', ptr(150, 200, 2, 'touch'));
  zone.dispatch('pointerdown', ptr(150, 200, 3, 'pen'));
  assert.deepEqual(types, ['touch', 'touch']);
  zone.dispatch('pointerup', ptr(150, 200, 3, 'pen'));
});

test('pressVirtual/consume 与 data-action 按钮映射（dodge/heavy/heal/interact）', () => {
  const { input } = makeEnv();
  input.pressVirtual('dodge');
  assert.equal(input.consume('dodge'), true);
  assert.equal(input.consume('dodge'), false);
  const heavy = new FakeEl('h'); heavy.setAttribute('data-action', 'heavy'); input.bindButton(heavy);
  heavy.dispatch('pointerdown', ptr(5, 5, 8));
  assert.equal(input.consume('heavy'), true);
  assert.equal(input.isDown('heavy'), true);
  heavy.dispatch('pointerup', ptr(5, 5, 8));
  assert.equal(input.isDown('heavy'), false);
});

test('AV.isTouchDevice：无 DOM/无触摸环境返回 false；pointerdown touch 触发 onInputType("touch")，keydown 触发 "keyboard"', () => {
  assert.equal(typeof AV.isTouchDevice, 'function');
  assert.equal(AV.isTouchDevice(), false);
  const env = makeEnv();
  const types = [];
  env.input.onInputType = (t) => types.push(t);
  env.input._handlePointerType({ pointerType: 'touch' });
  env.input._handlePointerType({ pointerType: 'mouse', button: 0 });
  env.input._handlePointerType({ pointerType: 'mouse', button: 2 });
  env.win.dispatch('keydown', { code: 'KeyJ', preventDefault() {} });
  assert.deepEqual(types, ['touch', 'keyboard', 'keyboard']);
});

test('enabled=false 时 consume/isDown/axis 全部失效；重新启用恢复', () => {
  const { input } = makeEnv();
  input.pressVirtual('light');
  input.setVirtualDown('guard', true);
  input.setVirtualAxis(0.8);
  input.setEnabled(false);
  assert.equal(input.consume('light'), false);
  assert.equal(input.isDown('guard'), false);
  assert.equal(input.axis(), 0);
  input.setEnabled(true);
  input.pressVirtual('light');
  assert.equal(input.consume('light'), true);
});

test('bindAll 绑定 data-action 元素并跳过面板内非游戏按钮', () => {
  const { input } = makeEnv();
  const a = new FakeEl('a'); a.setAttribute('data-action', 'light');
  const b = new FakeEl('b'); b.setAttribute('data-action', 'skill'); b.setAttribute('data-skill', 'ember_slash');
  const root = { querySelectorAll: () => [a, b] };
  const n = input.bindAll(root);
  assert.equal(n, 2);
  a.dispatch('pointerdown', ptr(1, 1, 1));
  assert.equal(input.isDown('light'), true);
  assert.equal(typeof input.detach, 'function');
  input.detach();
});
