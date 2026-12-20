'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 经典脚本挂到 globalThis.AV；测试按相对路径直接 require 源码
require('../../src/core/ads.js');
require('../../src/core/revive-fsm.js');

const AV = globalThis.AV;

/* ================================================================== *
 * 测试工具：最小 fake DOM / 回调收集 / 延时
 * ================================================================== */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class FakeElement {
  constructor(doc, tagName) {
    this.ownerDocument = doc;
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = Object.create(null);
    this.style = {};
    this.listeners = Object.create(null);
    this.textContent = '';
    this.disabled = false;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'disabled') this.disabled = true;
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name === 'disabled') this.disabled = false;
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }

  removeEventListener(type, fn) {
    const arr = this.listeners[type];
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  }

  dispatchEvent(ev) {
    ev = ev || {};
    ev.type = ev.type || 'click';
    ev.target = ev.target || this;
    if (!ev.preventDefault) {
      ev.preventDefault = function () {
        ev.defaultPrevented = true;
      };
    }
    const arr = (this.listeners[ev.type] || []).slice();
    for (const fn of arr) fn.call(this, ev);
    return !ev.defaultPrevented;
  }

  // 模拟浏览器：disabled 按钮不触发 click 事件
  click() {
    if (this.disabled) return;
    this.dispatchEvent({ type: 'click' });
  }

  listenerCount(type) {
    return (this.listeners[type] || []).length;
  }
}

function createFakeDocument() {
  const doc = {
    listeners: Object.create(null),
    createElement(tag) {
      return new FakeElement(doc, tag);
    },
    addEventListener(type, fn) {
      (doc.listeners[type] = doc.listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = doc.listeners[type];
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatchKey(key) {
      const ev = {
        type: 'keydown',
        key,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        }
      };
      const arr = (doc.listeners.keydown || []).slice();
      for (const fn of arr) fn.call(doc, ev);
      return ev;
    },
    listenerCount(type) {
      return (doc.listeners[type] || []).length;
    }
  };
  doc.documentElement = new FakeElement(doc, 'html');
  doc.body = new FakeElement(doc, 'body');
  doc.documentElement.appendChild(doc.body);
  return doc;
}

function findById(root, testId) {
  if (!root) return null;
  if (typeof root.getAttribute === 'function' && root.getAttribute('data-testid') === testId) return root;
  const children = root.children || [];
  for (const child of children) {
    const found = findById(child, testId);
    if (found) return found;
  }
  return null;
}

function overlayOf(doc) {
  return findById(doc.body, 'mock-ad-overlay');
}

// 同时收集默认 hooks 与本次 handlers 的回调，便于断言“各恰好一次”
function makeEvents() {
  const events = [];
  const add = (source, kind) => (result) => events.push({ source, kind, result });
  return {
    events,
    hooks: {
      onSuccess: add('hook', 'success'),
      onFail: add('hook', 'fail'),
      onCancel: add('hook', 'cancel')
    },
    handlers: {
      onSuccess: add('handler', 'success'),
      onFail: add('handler', 'fail'),
      onCancel: add('handler', 'cancel')
    }
  };
}

function createFakeTapAd() {
  const ad = {
    closeHandler: null,
    errorHandler: null,
    showCalls: 0,
    loadCalls: 0,
    onClose(fn) {
      this.closeHandler = fn;
    },
    onError(fn) {
      this.errorHandler = fn;
    },
    show() {
      this.showCalls += 1;
      return Promise.resolve();
    },
    load() {
      this.loadCalls += 1;
      return Promise.resolve();
    },
    emitClose(res) {
      if (this.closeHandler) this.closeHandler(res);
    },
    emitError(err) {
      if (this.errorHandler) this.errorHandler(err);
    }
  };
  return ad;
}

function freshAdState() {
  return { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 };
}

function fsmAt(state, options) {
  const fsm = new AV.ReviveFSM(options);
  if (state === 'ALIVE') return fsm;
  if (state === 'DEAD') {
    // 正常 API 下 die() 会自动离开 DEAD；这里直接构造 DEAD 以验证 chooseCheckpoint 的 DEAD 分支
    fsm.state = AV.REVIVE_STATES.DEAD;
    return fsm;
  }
  fsm.die({});
  if (state === 'OFFER_REVIVE') return fsm;
  if (state === 'AD_PLAYING') {
    fsm.beginAd('revive');
    return fsm;
  }
  if (state === 'REVIVE') {
    fsm.beginAd('revive');
    fsm.adSuccess();
    return fsm;
  }
  if (state === 'CHECKPOINT') {
    fsm.beginAd('drop_protect');
    fsm.adSuccess();
    return fsm;
  }
  throw new Error('unknown test state ' + state);
}

/* ================================================================== *
 * 一、AV.AdService 抽象基类
 * ================================================================== */
test('AdService 基类：四个方法存在，isAvailable=false，showRewarded 返回 rejected Promise 且不同步抛出', async () => {
  const calls = [];
  const base = new AV.AdService({
    onSuccess: (r) => calls.push(['hook-success', r]),
    onFail: (r) => calls.push(['hook-fail', r]),
    onCancel: (r) => calls.push(['hook-cancel', r])
  });

  for (const name of ['isAvailable', 'showRewarded', 'onSuccess', 'onFail', 'onCancel']) {
    assert.equal(typeof base[name], 'function', name + ' 应为函数');
  }
  assert.equal(base.isAvailable('revive'), false);
  assert.equal(base.isAvailable('drop_protect'), false);
  assert.equal(base.isAvailable('anything'), false);

  let pending;
  assert.doesNotThrow(() => {
    pending = base.showRewarded('revive', { onSuccess() { calls.push(['handler-success']); } });
  });
  assert.ok(pending && typeof pending.then === 'function');
  await assert.rejects(pending, /未实现/);
  await sleep(10);
  assert.deepEqual(calls, [], '基类未实现时不应调用任何 hooks');

  base.onSuccess({ a: 1 });
  base.onFail({ b: 2 });
  base.onCancel({ c: 3 });
  assert.deepEqual(calls, [
    ['hook-success', { a: 1 }],
    ['hook-fail', { b: 2 }],
    ['hook-cancel', { c: 3 }]
  ]);
});

test('AdService 基类：hooks 缺省或缺少回调时安全忽略', () => {
  const empty = new AV.AdService();
  assert.doesNotThrow(() => {
    empty.onSuccess({});
    empty.onFail({});
    empty.onCancel({});
  });
  assert.equal(empty.isAvailable('revive'), false);

  const partial = new AV.AdService({ onFail: null });
  assert.doesNotThrow(() => partial.onFail({}));
  assert.doesNotThrow(() => partial.onSuccess({}));
});

/* ================================================================== *
 * 二、AV.MockAdService —— Node 无 DOM 模式
 * ================================================================== */
test('MockAdService：Node 无 DOM 模式正常完成，hooks 与 handlers 各收到一次，结果字段完整', async () => {
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc: null, durationMs: 10, hooks });

  assert.equal(service instanceof AV.AdService, true);
  assert.equal(service.getProviderName(), 'mock');
  assert.equal(service.getMode(), 'complete');
  assert.deepEqual(service.getDiagnostics(), { provider: 'mock', mode: 'complete', active: false });
  assert.equal(service.isAvailable('revive'), true);
  assert.equal(service.isAvailable('drop_protect'), true);
  assert.equal(service.isAvailable('banner'), false);
  assert.equal(service.isAvailable(undefined), false);

  const promise = service.showRewarded('revive', handlers);
  assert.deepEqual(service.getDiagnostics(), { provider: 'mock', mode: 'complete', active: true });

  const result = await promise;
  assert.deepEqual(result, { status: 'completed', placement: 'revive', provider: 'mock', simulated: true });
  assert.deepEqual(service.getDiagnostics(), { provider: 'mock', mode: 'complete', active: false });
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:success', 'handler:success']);
  assert.equal(events[0].result, result);
  assert.equal(events[1].result, result);

  await sleep(30);
  assert.equal(events.length, 2, '只允许结算一次');
});

test('MockAdService：未传 doc 且无全局 document 时自动走无 DOM 路径', async () => {
  assert.equal(typeof globalThis.document, 'undefined');
  const service = new AV.MockAdService({ durationMs: 5 });
  const result = await service.showRewarded('drop_protect', {});
  assert.deepEqual(result, { status: 'completed', placement: 'drop_protect', provider: 'mock', simulated: true });
  assert.equal(service.getDiagnostics().active, false);
});

test('MockAdService：fail / cancel 模式在无 DOM 下按 durationMs 自动结算，错误码为 SIMULATED_FAIL / SIMULATED_CANCEL', async () => {
  // fail
  {
    const { events, hooks, handlers } = makeEvents();
    const service = new AV.MockAdService({ doc: null, durationMs: 5, mode: 'fail', hooks });
    assert.equal(service.isAvailable('revive'), true, 'fail 模式仍算可用');
    const result = await service.showRewarded('revive', handlers);
    assert.equal(result.status, 'failed');
    assert.equal(result.placement, 'revive');
    assert.equal(result.provider, 'mock');
    assert.equal(result.error.code, 'SIMULATED_FAIL');
    assert.equal(typeof result.error.message, 'string');
    assert.ok(result.error.message.length > 0);
    assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:fail', 'handler:fail']);
    assert.equal(service.getDiagnostics().active, false);
    await sleep(20);
    assert.equal(events.length, 2);
  }
  // cancel
  {
    const { events, hooks, handlers } = makeEvents();
    const service = new AV.MockAdService({ doc: null, durationMs: 5, mode: 'cancel', hooks });
    const result = await service.showRewarded('revive', handlers);
    assert.equal(result.status, 'cancelled');
    assert.equal(result.placement, 'revive');
    assert.equal(result.provider, 'mock');
    assert.equal(result.error.code, 'SIMULATED_CANCEL');
    assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:cancel', 'handler:cancel']);
    assert.equal(service.getDiagnostics().active, false);
    await sleep(20);
    assert.equal(events.length, 2);
  }
});

test('MockAdService：unavailable 模式 isAvailable=false，showRewarded 异步 onFail（UNAVAILABLE），绝不 reject', async () => {
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc: null, durationMs: 5, mode: 'unavailable', hooks });
  assert.equal(service.isAvailable('revive'), false);
  assert.equal(service.isAvailable('drop_protect'), false);

  const promise = service.showRewarded('revive', handlers);
  assert.equal(events.length, 0, 'onFail 必须异步');
  const result = await promise;
  assert.equal(result.status, 'failed');
  assert.equal(result.placement, 'revive');
  assert.equal(result.provider, 'mock');
  assert.equal(result.error.code, 'UNAVAILABLE');
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:fail', 'handler:fail']);
  assert.equal(service.getDiagnostics().active, false);

  // setMode 可恢复
  service.setMode('complete');
  assert.equal(service.getMode(), 'complete');
  assert.equal(service.isAvailable('revive'), true);
  const ok = await service.showRewarded('revive', {});
  assert.equal(ok.status, 'completed');
});

test('MockAdService：未知 placement 返回 isAvailable=false，showRewarded 异步 onFail（UNKNOWN_PLACEMENT）', async () => {
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc: null, durationMs: 5, hooks });
  assert.equal(service.isAvailable('banner'), false);
  const promise = service.showRewarded('banner', handlers);
  assert.equal(events.length, 0, 'onFail 必须异步');
  const result = await promise;
  assert.equal(result.status, 'failed');
  assert.equal(result.placement, 'banner');
  assert.equal(result.error.code, 'UNKNOWN_PLACEMENT');
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:fail', 'handler:fail']);
  assert.equal(service.getDiagnostics().active, false);
});

test('MockAdService：播放中再次调用返回 BUSY（异步、恰好一次），不干扰当前广告；同一实例可连续复用', async () => {
  const firstEvents = [];
  const busyHooks = [];
  const busyHandlers = [];
  const service = new AV.MockAdService({
    doc: null,
    durationMs: 40,
    mode: 'complete',
    hooks: {
      onSuccess: (r) => firstEvents.push(['hook-success', r]),
      onFail: (r) => busyHooks.push(r)
    }
  });

  const firstPromise = service.showRewarded('revive', {
    onSuccess: (r) => firstEvents.push(['handler-success', r])
  });
  let busySync = 0;
  const busyPromise = service.showRewarded('drop_protect', {
    onFail: (r) => {
      busySync += 1;
      busyHandlers.push(r);
    }
  });
  assert.equal(busySync, 0, 'BUSY 的 onFail 必须异步');
  const busyResult = await busyPromise;
  assert.equal(busyResult.status, 'failed');
  assert.equal(busyResult.placement, 'drop_protect');
  assert.equal(busyResult.provider, 'mock');
  assert.equal(busyResult.error.code, 'BUSY');
  assert.equal(busyResult.error.message, '广告正在播放中');
  assert.equal(busyHandlers.length, 1);
  assert.equal(busyHooks.length, 1);
  assert.equal(service.getDiagnostics().active, true, '当前广告仍在播放');

  const firstResult = await firstPromise;
  assert.deepEqual(firstResult, { status: 'completed', placement: 'revive', provider: 'mock', simulated: true });
  assert.deepEqual(firstEvents.map((e) => e[0]), ['hook-success', 'handler-success']);
  assert.equal(busyHandlers.length, 1);
  assert.equal(busyHooks.length, 1);
  assert.equal(service.getDiagnostics().active, false);

  // 连续复用：complete → fail → cancel
  const second = await service.showRewarded('revive', {});
  assert.equal(second.status, 'completed');
  service.setMode('fail');
  const third = await service.showRewarded('revive', {});
  assert.equal(third.status, 'failed');
  assert.equal(third.error.code, 'SIMULATED_FAIL');
  service.setMode('cancel');
  const fourth = await service.showRewarded('drop_protect', {});
  assert.equal(fourth.status, 'cancelled');
  assert.equal(fourth.error.code, 'SIMULATED_CANCEL');
  assert.equal(service.getDiagnostics().active, false);
});

test('MockAdService：同一回调同时出现在 hooks 与 handlers 时只调用一次（成功与 BUSY 两条路径）', async () => {
  const successCalls = [];
  const failCalls = [];
  const sharedSuccess = (r) => successCalls.push(r);
  const sharedFail = (r) => failCalls.push(r);
  const service = new AV.MockAdService({
    doc: null,
    durationMs: 30,
    mode: 'complete',
    hooks: { onSuccess: sharedSuccess, onFail: sharedFail }
  });

  const firstPromise = service.showRewarded('revive', { onSuccess: sharedSuccess });
  const busy = await service.showRewarded('revive', { onFail: sharedFail });
  assert.equal(busy.error.code, 'BUSY');
  assert.equal(failCalls.length, 1, 'BUSY 的同一 onFail 函数只调用一次');

  const first = await firstPromise;
  assert.equal(first.status, 'completed');
  assert.equal(successCalls.length, 1, '成功的同一 onSuccess 函数只调用一次');
  assert.equal(successCalls[0], first);
});

test('MockAdService：hooks / handlers 回调抛错不影响结算，Promise 不 reject，且 DOM/监听已清理', async () => {
  // 无 DOM 路径
  {
    const service = new AV.MockAdService({
      doc: null,
      durationMs: 5,
      hooks: { onSuccess() { throw new Error('hook boom'); } }
    });
    let promise;
    assert.doesNotThrow(() => {
      promise = service.showRewarded('revive', { onSuccess() { throw new Error('handler boom'); } });
    });
    const result = await promise;
    assert.equal(result.status, 'completed');
    assert.equal(service.getDiagnostics().active, false);
    assert.ok(service._lastCallbackError instanceof Error);
  }
  // DOM 路径：取消回调抛错也不应让 Promise reject 或残留覆盖层
  {
    const doc = createFakeDocument();
    const service = new AV.MockAdService({
      doc,
      durationMs: 0,
      mode: 'complete',
      hooks: { onCancel() { throw new Error('hook boom'); } }
    });
    let promise;
    assert.doesNotThrow(() => {
      promise = service.showRewarded('revive', { onCancel() { throw new Error('handler boom'); } });
    });
    const overlay = overlayOf(doc);
    assert.ok(overlay);
    findById(overlay, 'mock-ad-close').click();
    const result = await promise;
    assert.equal(result.status, 'cancelled');
    assert.equal(result.error.code, 'USER_CANCELLED');
    assert.equal(overlayOf(doc), null);
    assert.equal(doc.listenerCount('keydown'), 0);
    assert.equal(service.getDiagnostics().active, false);
    assert.ok(service._lastCallbackError instanceof Error);
  }
});

test('MockAdService：setMode / getMode / getDiagnostics 与非法 mode 校验', () => {
  const service = new AV.MockAdService({ doc: null, durationMs: 5 });
  assert.equal(service.getProviderName(), 'mock');
  assert.equal(service.getMode(), 'complete');

  assert.equal(service.setMode('fail'), 'fail');
  assert.equal(service.getMode(), 'fail');
  assert.deepEqual(service.getDiagnostics(), { provider: 'mock', mode: 'fail', active: false });
  service.setMode('cancel');
  assert.equal(service.getMode(), 'cancel');
  service.setMode('unavailable');
  assert.equal(service.isAvailable('revive'), false);
  assert.deepEqual(service.getDiagnostics(), { provider: 'mock', mode: 'unavailable', active: false });

  assert.throws(() => service.setMode('weird'), /mode=weird/);
  assert.equal(service.getMode(), 'unavailable', '非法 setMode 不改变原 mode');
  assert.throws(() => new AV.MockAdService({ mode: 'weird' }), /mode=weird/);
});

/* ================================================================== *
 * 三、AV.MockAdService —— 浏览器（注入 fake document）模式
 * ================================================================== */
test('MockAdService（假 DOM）：覆盖层结构、倒计时刷新、按钮禁用→启用、点击领取、DOM/监听/定时器清理', async () => {
  const doc = createFakeDocument();
  let now = 1000000;
  const clock = () => now;
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc, clock, durationMs: 5000, mode: 'complete', hooks });

  const promise = service.showRewarded('revive', handlers);
  assert.equal(service.getDiagnostics().active, true);

  const overlay = overlayOf(doc);
  assert.ok(overlay, '应创建覆盖层');
  assert.equal(overlay.getAttribute('data-testid'), 'mock-ad-overlay');
  assert.equal(overlay.getAttribute('role'), 'dialog');
  assert.equal(overlay.getAttribute('aria-modal'), 'true');
  assert.equal(overlay.style.position, 'fixed');
  assert.equal(overlay.style.inset, '0');
  assert.equal(overlay.style.top, '0');
  assert.equal(overlay.style.left, '0');
  assert.equal(overlay.style.zIndex, '9999');
  assert.ok(Number(overlay.style.zIndex) >= 9000, 'z-index 应不低于 9000');
  assert.equal(doc.body.children.length, 1);
  assert.equal(doc.listenerCount('keydown'), 1);

  const ribbon = findById(overlay, 'mock-ad-ribbon');
  assert.ok(ribbon);
  assert.ok(ribbon.textContent.indexOf('本地测试广告 · 非真实广告') >= 0, '必须醒目标注本地测试广告');
  assert.equal(findById(overlay, 'mock-ad-title').textContent, '观看广告复活');

  const countdown = findById(overlay, 'mock-ad-countdown');
  const reward = findById(overlay, 'mock-ad-reward');
  const close = findById(overlay, 'mock-ad-close');
  assert.equal(countdown.textContent, '广告还剩 5 秒');
  assert.equal(reward.disabled, true);
  assert.equal(reward.textContent, '观看完成可领取');
  assert.equal(reward.getAttribute('disabled'), 'disabled');
  assert.equal(close.textContent, '关闭广告（不领取奖励）');
  assert.equal(close.disabled, false);

  // 倒计时结束前点击领取无效（即使绕过 disabled 直接派发 click 也不结算）
  reward.dispatchEvent({ type: 'click' });
  await sleep(10);
  assert.equal(events.length, 0);
  assert.equal(service.getDiagnostics().active, true);

  // 时间推进到剩余 1.6s → 向上取整显示 2 秒，仍未启用
  now += 3400;
  await sleep(180);
  assert.equal(countdown.textContent, '广告还剩 2 秒');
  assert.equal(reward.disabled, true);
  assert.equal(events.length, 0);

  // 时间推进到结束 → 0 秒，奖励按钮启用并改文案；但绝不自动发奖
  now += 1700;
  await sleep(180);
  assert.equal(countdown.textContent, '广告还剩 0 秒');
  assert.equal(reward.disabled, false);
  assert.equal(reward.getAttribute('disabled'), null);
  assert.equal(reward.textContent, '领取奖励');
  assert.equal(events.length, 0, '倒计时结束不应自动发奖');
  assert.equal(findById(overlay, 'mock-ad-error'), null);

  reward.click();
  const result = await promise;
  assert.deepEqual(result, { status: 'completed', placement: 'revive', provider: 'mock', simulated: true });
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.body.children.length, 0);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:success', 'handler:success']);
  assert.equal(events[0].result, result);
  assert.equal(events[1].result, result);

  await sleep(150);
  assert.equal(events.length, 2, '结算后不得再次回调');
  assert.equal(overlayOf(doc), null);
});

test('MockAdService（假 DOM）：真实时钟下倒计时约每 100ms 刷新，durationMs 很短也会启用按钮但必须点击领取', async () => {
  const doc = createFakeDocument();
  const service = new AV.MockAdService({ doc, durationMs: 250, mode: 'complete' });
  const promise = service.showRewarded('revive', {});
  const overlay = overlayOf(doc);
  const countdown = findById(overlay, 'mock-ad-countdown');
  const reward = findById(overlay, 'mock-ad-reward');
  assert.equal(countdown.textContent, '广告还剩 1 秒');
  assert.equal(reward.disabled, true);

  await sleep(340);
  assert.equal(countdown.textContent, '广告还剩 0 秒');
  assert.equal(reward.disabled, false);
  assert.equal(reward.textContent, '领取奖励');
  assert.equal(service.getDiagnostics().active, true, '倒计时结束但未点击领取前仍处于播放中');

  reward.click();
  const result = await promise;
  assert.deepEqual(result, { status: 'completed', placement: 'revive', provider: 'mock', simulated: true });
  assert.equal(overlayOf(doc), null);
});

test('MockAdService（假 DOM）：durationMs<=0 立即启用奖励按钮，仍需用户点击领取（drop_protect 标题），且可复用', async () => {
  const doc = createFakeDocument();
  const service = new AV.MockAdService({ doc, durationMs: 0, mode: 'complete' });
  const events = [];

  const promise = service.showRewarded('drop_protect', { onSuccess: (r) => events.push(r) });
  const overlay = overlayOf(doc);
  assert.ok(overlay);
  assert.equal(findById(overlay, 'mock-ad-title').textContent, '观看广告 · 守护余火');
  assert.equal(findById(overlay, 'mock-ad-countdown').textContent, '广告还剩 0 秒');
  const reward = findById(overlay, 'mock-ad-reward');
  assert.equal(reward.disabled, false);
  assert.equal(reward.textContent, '领取奖励');

  await sleep(120);
  assert.equal(events.length, 0, '浏览器中不得自动发奖');
  assert.equal(service.getDiagnostics().active, true);
  assert.ok(overlayOf(doc), '未领取前覆盖层仍在');

  reward.click();
  const result = await promise;
  assert.deepEqual(result, { status: 'completed', placement: 'drop_protect', provider: 'mock', simulated: true });
  assert.equal(events.length, 1);
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);

  // 同一实例复用第二次
  const promise2 = service.showRewarded('revive', { onSuccess: (r) => events.push(r) });
  const overlay2 = overlayOf(doc);
  assert.ok(overlay2 && overlay2 !== overlay);
  assert.equal(findById(overlay2, 'mock-ad-title').textContent, '观看广告复活');
  findById(overlay2, 'mock-ad-reward').click();
  const result2 = await promise2;
  assert.deepEqual(result2, { status: 'completed', placement: 'revive', provider: 'mock', simulated: true });
  assert.equal(events.length, 2);
  assert.equal(overlayOf(doc), null);
  assert.equal(service.getDiagnostics().active, false);
});

test('MockAdService（假 DOM）：complete 模式下关闭按钮与 Escape 都结算为取消（USER_CANCELLED）并清理', async () => {
  const doc = createFakeDocument();
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc, durationMs: 5000, mode: 'complete', hooks });

  // 关闭按钮
  let promise = service.showRewarded('revive', handlers);
  let overlay = overlayOf(doc);
  assert.ok(overlay);
  findById(overlay, 'mock-ad-close').click();
  let result = await promise;
  assert.equal(result.status, 'cancelled');
  assert.equal(result.placement, 'revive');
  assert.equal(result.provider, 'mock');
  assert.equal(result.error.code, 'USER_CANCELLED');
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:cancel', 'handler:cancel']);
  await sleep(150);
  assert.equal(events.length, 2, '取消后不得再次结算');

  // Escape（复用同一实例）
  events.length = 0;
  promise = service.showRewarded('revive', handlers);
  overlay = overlayOf(doc);
  assert.ok(overlay);
  const ev = doc.dispatchKey('Escape');
  assert.equal(ev.defaultPrevented, true);
  result = await promise;
  assert.equal(result.status, 'cancelled');
  assert.equal(result.error.code, 'USER_CANCELLED');
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:cancel', 'handler:cancel']);

  // 非 Escape 按键不触发结算
  events.length = 0;
  promise = service.showRewarded('revive', handlers);
  overlay = overlayOf(doc);
  doc.dispatchKey('Enter');
  await sleep(10);
  assert.equal(events.length, 0);
  assert.equal(service.getDiagnostics().active, true);
  findById(overlay, 'mock-ad-close').click();
  await promise;
  assert.equal(events.length, 2);
});

test('MockAdService（假 DOM）：fail 模式约 600ms 显示加载失败，不自动关闭、按钮保持禁用，点关闭后 onFail 一次', async () => {
  const doc = createFakeDocument();
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc, durationMs: 80, mode: 'fail', hooks });

  const promise = service.showRewarded('revive', handlers);
  const overlay = overlayOf(doc);
  assert.ok(overlay);
  const errorEl = findById(overlay, 'mock-ad-error');
  const reward = findById(overlay, 'mock-ad-reward');
  const close = findById(overlay, 'mock-ad-close');
  assert.ok(errorEl, 'fail 模式应存在错误节点');
  assert.equal(errorEl.textContent, '广告加载失败（本地模拟）');
  assert.equal(errorEl.style.display, 'none', '刚打开时错误提示应隐藏');
  assert.equal(close.textContent, '关闭');
  assert.equal(reward.disabled, true);
  assert.equal(events.length, 0);

  await sleep(680);
  assert.equal(errorEl.style.display, 'block', '约 600ms 后应显示加载失败提示');
  assert.equal(errorEl.getAttribute('hidden'), null);
  assert.equal(reward.disabled, true);
  assert.equal(reward.textContent, '观看完成可领取', 'fail 模式奖励按钮必须保持禁用');
  assert.equal(findById(overlay, 'mock-ad-countdown').textContent, '广告还剩 0 秒');
  assert.equal(overlayOf(doc), overlay, 'fail 模式不得自动关闭');
  assert.equal(events.length, 0, '显示失败提示时不得自动结算');

  // 奖励按钮保持禁用：即使直接派发 click 也不成功
  reward.dispatchEvent({ type: 'click' });
  await sleep(10);
  assert.equal(events.length, 0);

  close.click();
  const result = await promise;
  assert.equal(result.status, 'failed');
  assert.equal(result.placement, 'revive');
  assert.equal(result.provider, 'mock');
  assert.equal(result.error.code, 'SIMULATED_FAIL');
  assert.match(result.error.message, /广告加载失败/);
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:fail', 'handler:fail']);
  await sleep(60);
  assert.equal(events.length, 2);
});

test('MockAdService（假 DOM）：fail 模式按 Escape 等同点关闭 → onFail，并清理 600ms 定时器', async () => {
  const doc = createFakeDocument();
  const fails = [];
  const service = new AV.MockAdService({ doc, durationMs: 5000, mode: 'fail' });
  const promise = service.showRewarded('revive', { onFail: (r) => fails.push(r) });
  const overlay = overlayOf(doc);
  assert.ok(overlay);
  const errorEl = findById(overlay, 'mock-ad-error');

  doc.dispatchKey('Escape');
  const result = await promise;
  assert.equal(result.status, 'failed');
  assert.equal(result.error.code, 'SIMULATED_FAIL');
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);
  assert.equal(fails.length, 1);

  // 等待超过 600ms：已清理的定时器不应再操作已移除的节点或重复回调
  await sleep(680);
  assert.equal(fails.length, 1);
  assert.equal(errorEl.style.display, 'none');
  assert.equal(doc.body.children.length, 0);
});

test('MockAdService（假 DOM）：cancel 模式约 600ms 自动关闭并结算为取消，不自动成功、DOM 清理', async () => {
  const doc = createFakeDocument();
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.MockAdService({ doc, durationMs: 80, mode: 'cancel', hooks });

  const promise = service.showRewarded('drop_protect', handlers);
  const overlay = overlayOf(doc);
  assert.ok(overlay);
  assert.equal(findById(overlay, 'mock-ad-title').textContent, '观看广告 · 守护余火');
  assert.equal(findById(overlay, 'mock-ad-close').textContent, '关闭广告（不领取奖励）');
  assert.equal(findById(overlay, 'mock-ad-reward').disabled, true);
  assert.equal(events.length, 0);

  await sleep(680);
  const result = await promise;
  assert.equal(result.status, 'cancelled');
  assert.equal(result.placement, 'drop_protect');
  assert.equal(result.provider, 'mock');
  assert.equal(result.error.code, 'USER_CANCELLED');
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.body.children.length, 0);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:cancel', 'handler:cancel']);

  await sleep(60);
  assert.equal(events.length, 2, '自动取消只允许结算一次');
});

test('MockAdService（假 DOM）：cancel 模式提前点关闭立即取消，且 600ms 后不会二次回调', async () => {
  const doc = createFakeDocument();
  const cancels = [];
  const successes = [];
  const service = new AV.MockAdService({ doc, durationMs: 5000, mode: 'cancel' });
  const promise = service.showRewarded('revive', {
    onSuccess: (r) => successes.push(r),
    onCancel: (r) => cancels.push(r)
  });
  const overlay = overlayOf(doc);
  assert.ok(overlay);
  findById(overlay, 'mock-ad-close').click();
  const result = await promise;
  assert.equal(result.status, 'cancelled');
  assert.equal(result.error.code, 'USER_CANCELLED');
  assert.equal(overlayOf(doc), null);
  assert.equal(cancels.length, 1);
  assert.equal(successes.length, 0);

  await sleep(680);
  assert.equal(cancels.length, 1, '600ms 自动取消定时器应已清理');
  assert.equal(successes.length, 0);
  assert.equal(service.getDiagnostics().active, false);
});

test('MockAdService（假 DOM）：播放中再次调用返回 BUSY，覆盖层与当前广告不受干扰；同实例后续可复用', async () => {
  const doc = createFakeDocument();
  const fails = [];
  const service = new AV.MockAdService({ doc, durationMs: 5000, mode: 'complete' });

  const firstPromise = service.showRewarded('revive', {});
  const overlay1 = overlayOf(doc);
  assert.ok(overlay1);

  const busy = await service.showRewarded('drop_protect', { onFail: (r) => fails.push(r) });
  assert.equal(busy.status, 'failed');
  assert.equal(busy.placement, 'drop_protect');
  assert.equal(busy.error.code, 'BUSY');
  assert.equal(busy.error.message, '广告正在播放中');
  assert.equal(fails.length, 1);
  assert.equal(overlayOf(doc), overlay1, 'BUSY 不得移除当前覆盖层');
  assert.equal(service.getDiagnostics().active, true);
  assert.equal(doc.listenerCount('keydown'), 1);

  // 当前广告仍可正常关闭
  findById(overlay1, 'mock-ad-close').click();
  const first = await firstPromise;
  assert.equal(first.status, 'cancelled');
  assert.equal(overlayOf(doc), null);
  assert.equal(service.getDiagnostics().active, false);

  // 后续可继续复用
  const secondPromise = service.showRewarded('revive', {});
  const overlay2 = overlayOf(doc);
  assert.ok(overlay2 && overlay2 !== overlay1);
  findById(overlay2, 'mock-ad-close').click();
  const second = await secondPromise;
  assert.equal(second.status, 'cancelled');
  assert.equal(overlayOf(doc), null);
  assert.equal(fails.length, 1);
  assert.equal(service.getDiagnostics().active, false);
});

test('MockAdService（假 DOM）：未传 doc 时在构造时检测全局 document 并走浏览器路径', async () => {
  assert.equal(typeof globalThis.document, 'undefined');
  const fakeDoc = createFakeDocument();
  globalThis.document = fakeDoc;
  try {
    const service = new AV.MockAdService({ durationMs: 0 });
    const promise = service.showRewarded('revive', {});
    assert.ok(overlayOf(fakeDoc), '应使用全局 document 创建覆盖层');
    findById(fakeDoc.body, 'mock-ad-reward').click();
    const result = await promise;
    assert.equal(result.status, 'completed');
    assert.equal(overlayOf(fakeDoc), null);
  } finally {
    delete globalThis.document;
  }
  assert.equal(typeof globalThis.document, 'undefined');
});

test('MockAdService：destroy() 结算进行中的广告为取消并清理 DOM/监听，之后实例仍可再次使用', async () => {
  const doc = createFakeDocument();
  const cancels = [];
  const service = new AV.MockAdService({ doc, durationMs: 5000, mode: 'complete' });
  const promise = service.showRewarded('revive', { onCancel: (r) => cancels.push(r) });
  assert.ok(overlayOf(doc));

  service.destroy();
  const result = await promise;
  assert.equal(result.status, 'cancelled');
  assert.equal(result.error.code, 'DESTROYED');
  assert.equal(cancels.length, 1);
  assert.equal(overlayOf(doc), null);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(service.getDiagnostics().active, false);

  // 再次调用 destroy 安全
  assert.doesNotThrow(() => service.destroy());
  assert.doesNotThrow(() => service.destroy());

  // destroy 后仍可作为 mock 继续使用
  service.setMode('complete');
  const promise2 = service.showRewarded('revive', {});
  const overlay2 = overlayOf(doc);
  assert.ok(overlay2);
  findById(overlay2, 'mock-ad-close').click();
  await promise2;
  assert.equal(overlayOf(doc), null);
});

/* ================================================================== *
 * 四、AV.TapTapAdService（占位适配器，使用 fake sdk）
 * ================================================================== */
test('TapTapAdService：缺 SDK / 缺 unit 时异步 onFail（SDK_UNAVAILABLE），不 reject、不伪造成功', async () => {
  // 缺 SDK
  {
    const events = [];
    const service = new AV.TapTapAdService({
      units: { revive: 'adunit-revive' },
      sdk: null,
      hooks: {
        onSuccess: (r) => events.push(['hook-success', r]),
        onFail: (r) => events.push(['hook-fail', r]),
        onCancel: (r) => events.push(['hook-cancel', r])
      }
    });
    assert.equal(service.isAvailable('revive'), false);
    let sync = 0;
    const promise = service.showRewarded('revive', {
      onFail: (r) => {
        sync += 1;
        events.push(['handler-fail', r]);
      }
    });
    assert.equal(sync, 0, 'onFail 必须异步');
    const result = await promise;
    assert.equal(result.status, 'failed');
    assert.equal(result.placement, 'revive');
    assert.equal(result.provider, 'taptap');
    assert.equal(result.error.code, 'SDK_UNAVAILABLE');
    assert.deepEqual(events, [['hook-fail', result], ['handler-fail', result]]);
    await sleep(20);
    assert.equal(events.length, 2);
  }

  // 缺 unit
  {
    let createCalls = 0;
    const sdk = {
      createRewardedVideoAd() {
        createCalls += 1;
        throw new Error('缺 unit 时不应创建广告');
      }
    };
    const service = new AV.TapTapAdService({ units: { revive: 'adunit-revive' }, sdk });
    assert.equal(service.isAvailable('revive'), true);
    assert.equal(service.isAvailable('drop_protect'), false);

    let sync = 0;
    const promise = service.showRewarded('drop_protect', { onFail() { sync += 1; } });
    assert.equal(sync, 0, 'onFail 必须异步');
    const result = await promise;
    assert.equal(result.status, 'failed');
    assert.equal(result.placement, 'drop_protect');
    assert.equal(result.error.code, 'SDK_UNAVAILABLE');
    assert.equal(createCalls, 0);

    const empty = new AV.TapTapAdService({ units: {}, sdk });
    assert.equal(empty.isAvailable('revive'), false);
    const r2 = await empty.showRewarded('revive', {});
    assert.equal(r2.status, 'failed');
    assert.equal(r2.error.code, 'SDK_UNAVAILABLE');
    assert.equal(createCalls, 0);

    // sdk 缺 createRewardedVideoAd
    const noCreate = new AV.TapTapAdService({ units: { revive: 'adunit-revive' }, sdk: {} });
    assert.equal(noCreate.isAvailable('revive'), false);
    const r3 = await noCreate.showRewarded('revive', {});
    assert.equal(r3.error.code, 'SDK_UNAVAILABLE');
  }
});

test('TapTapAdService：使用 fake sdk 验证 isEnded=true→onSuccess、isEnded=false→onCancel、onError→onFail，且每条路径恰好结算一次', async () => {
  const requested = [];
  let currentAd = createFakeTapAd();
  const sdk = {
    createRewardedVideoAd(opts) {
      requested.push(opts);
      return currentAd;
    }
  };
  const { events, hooks, handlers } = makeEvents();
  const service = new AV.TapTapAdService({
    units: { revive: 'adunit-revive', drop_protect: 'adunit-drop' },
    sdk,
    hooks
  });
  assert.equal(service instanceof AV.AdService, true);
  assert.equal(service.isAvailable('revive'), true);
  assert.equal(service.isAvailable('drop_protect'), true);
  assert.equal(service.getProviderName(), 'taptap');

  // 1) isEnded=true → onSuccess
  const p1 = service.showRewarded('revive', handlers);
  assert.deepEqual(requested[0], { adUnitId: 'adunit-revive' });
  assert.equal(currentAd.showCalls, 1);
  assert.equal(events.length, 0);
  currentAd.emitClose({ isEnded: true });
  const r1 = await p1;
  assert.deepEqual(r1, { status: 'completed', placement: 'revive', provider: 'taptap' });
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:success', 'handler:success']);
  // 结算后再次触发 onError / onClose 不得重复回调
  currentAd.emitError({ code: 1, message: 'late' });
  currentAd.emitClose({ isEnded: false });
  await sleep(20);
  assert.equal(events.length, 2);

  // 2) isEnded=false → onCancel（每次重新创建广告，adUnitId 使用对应 unit）
  events.length = 0;
  currentAd = createFakeTapAd();
  const p2 = service.showRewarded('drop_protect', handlers);
  assert.deepEqual(requested[1], { adUnitId: 'adunit-drop' });
  currentAd.emitClose({ isEnded: false });
  const r2 = await p2;
  assert.equal(r2.status, 'cancelled');
  assert.equal(r2.placement, 'drop_protect');
  assert.equal(r2.provider, 'taptap');
  assert.equal(r2.error.code, 'USER_CANCELLED');
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:cancel', 'handler:cancel']);
  await sleep(20);
  assert.equal(events.length, 2);

  // 2b) onClose 无参数 / isEnded 缺失 → onCancel
  events.length = 0;
  currentAd = createFakeTapAd();
  const p2b = service.showRewarded('revive', handlers);
  currentAd.emitClose(undefined);
  const r2b = await p2b;
  assert.equal(r2b.status, 'cancelled');
  assert.equal(r2b.error.code, 'USER_CANCELLED');

  // 3) onError → onFail
  events.length = 0;
  currentAd = createFakeTapAd();
  const p3 = service.showRewarded('revive', handlers);
  currentAd.emitError({ code: 1004, message: 'no fill' });
  const r3 = await p3;
  assert.equal(r3.status, 'failed');
  assert.equal(r3.placement, 'revive');
  assert.equal(r3.provider, 'taptap');
  assert.equal(r3.error.code, '1004');
  assert.equal(r3.error.message, 'no fill');
  assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:fail', 'handler:fail']);
  currentAd.emitClose({ isEnded: true });
  await sleep(20);
  assert.equal(events.length, 2, 'onError 结算后不得再被 onClose 结算');
});

test('TapTapAdService：show 失败后尝试 load 再 show；再失败则 onFail；同步 throw 被保护为异步 onFail', async () => {
  // show 第一次失败、load 成功、第二次 show 成功，再由 onClose 结算成功
  {
    const ad = createFakeTapAd();
    let showCount = 0;
    ad.show = function () {
      showCount += 1;
      if (showCount === 1) return Promise.reject(new Error('not loaded'));
      return Promise.resolve();
    };
    const service = new AV.TapTapAdService({ units: { revive: 'u1' }, sdk: { createRewardedVideoAd() { return ad; } } });
    const promise = service.showRewarded('revive', {});
    const result = await Promise.race([
      promise,
      sleep(50).then(() => 'pending')
    ]);
    assert.equal(result, 'pending', 'show 重试成功后应等待 onClose');
    assert.equal(showCount, 2);
    assert.equal(ad.loadCalls, 1);
    ad.emitClose({ isEnded: true });
    const finalResult = await promise;
    assert.equal(finalResult.status, 'completed');
    assert.equal(finalResult.provider, 'taptap');
  }

  // show 失败 + load 成功 + 第二次 show 仍失败 → onFail（SHOW_FAILED）
  {
    const ad = createFakeTapAd();
    ad.show = function () {
      ad.showCalls += 1;
      return Promise.reject(new Error('show failed #' + ad.showCalls));
    };
    const { events, hooks, handlers } = makeEvents();
    const service = new AV.TapTapAdService({ units: { revive: 'u1' }, sdk: { createRewardedVideoAd() { return ad; } }, hooks });
    const result = await service.showRewarded('revive', handlers);
    assert.equal(result.status, 'failed');
    assert.equal(result.placement, 'revive');
    assert.equal(result.provider, 'taptap');
    assert.equal(result.error.code, 'SHOW_FAILED');
    assert.match(result.error.message, /show failed/);
    assert.equal(ad.showCalls, 2);
    assert.equal(ad.loadCalls, 1);
    assert.deepEqual(events.map((e) => e.source + ':' + e.kind), ['hook:fail', 'handler:fail']);
  }

  // load 也失败 → onFail
  {
    const ad = createFakeTapAd();
    ad.show = function () { ad.showCalls += 1; return Promise.reject(new Error('show failed')); };
    ad.load = function () { ad.loadCalls += 1; return Promise.reject(new Error('load failed')); };
    const service = new AV.TapTapAdService({ units: { revive: 'u1' }, sdk: { createRewardedVideoAd() { return ad; } } });
    const result = await service.showRewarded('revive', {});
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, 'SHOW_FAILED');
    assert.equal(ad.showCalls, 1);
    assert.equal(ad.loadCalls, 1);
  }

  // createRewardedVideoAd 同步 throw → 异步 onFail
  {
    const sync = [];
    const service = new AV.TapTapAdService({
      units: { revive: 'u1' },
      sdk: { createRewardedVideoAd() { throw new Error('boom'); } }
    });
    let syncCalls = 0;
    let promise;
    assert.doesNotThrow(() => {
      promise = service.showRewarded('revive', {
        onFail: (r) => {
          syncCalls += 1;
          sync.push(r);
        }
      });
    });
    assert.equal(syncCalls, 0, '失败回调必须异步');
    const result = await promise;
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, 'CREATE_FAILED');
    assert.match(result.error.message, /boom/);
    assert.equal(sync.length, 1);
  }

  // ad.show() 同步 throw → 被捕获，走 load 重试，仍 throw → onFail
  {
    const ad = createFakeTapAd();
    ad.show = function () {
      ad.showCalls += 1;
      throw new Error('sync show explosion');
    };
    const service = new AV.TapTapAdService({ units: { revive: 'u1' }, sdk: { createRewardedVideoAd() { return ad; } } });
    let promise;
    assert.doesNotThrow(() => { promise = service.showRewarded('revive', {}); });
    const result = await promise;
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, 'SHOW_FAILED');
    assert.match(result.error.message, /sync show explosion/);
    assert.equal(ad.showCalls, 2);
    assert.equal(ad.loadCalls, 1);
  }
});

test('TapTapAdService：hooks 与 handlers 为同一函数时只调用一次', async () => {
  let calls = 0;
  const shared = () => { calls += 1; };
  const ad = createFakeTapAd();
  const service = new AV.TapTapAdService({
    units: { revive: 'u1' },
    sdk: { createRewardedVideoAd() { return ad; } },
    hooks: { onSuccess: shared }
  });
  const promise = service.showRewarded('revive', { onSuccess: shared });
  ad.emitClose({ isEnded: true });
  const result = await promise;
  assert.equal(result.status, 'completed');
  assert.equal(calls, 1);
});

/* ================================================================== *
 * 五、AV.createAdService
 * ================================================================== */
test('createAdService：mock / taptap / auto 的选择逻辑与参数透传', async () => {
  const doc = createFakeDocument();

  // 显式 mock：mode / durationMs / doc / hooks 透传
  const hookCalls = [];
  const mock = AV.createAdService({
    provider: 'mock',
    mode: 'cancel',
    durationMs: 12,
    doc,
    hooks: { onCancel: (r) => hookCalls.push(r) }
  });
  assert.ok(mock instanceof AV.MockAdService);
  assert.equal(mock.getMode(), 'cancel');
  const mockPromise = mock.showRewarded('revive', {});
  const overlay = overlayOf(doc);
  assert.ok(overlay, 'doc 应透传到 MockAdService');
  findById(overlay, 'mock-ad-close').click();
  const mockResult = await mockPromise;
  assert.equal(mockResult.status, 'cancelled');
  assert.equal(hookCalls.length, 1);

  // 显式 mock 且 doc:null → 无 DOM 模式
  const headless = AV.createAdService({ provider: 'mock', durationMs: 5, doc: null });
  const headlessResult = await headless.showRewarded('revive', {});
  assert.equal(headlessResult.status, 'completed');

  // 无 sdk 的 auto → Mock
  delete globalThis.tt;
  const autoMock = AV.createAdService({});
  assert.ok(autoMock instanceof AV.MockAdService);
  assert.equal(autoMock.getMode(), 'complete');

  // 有 sdk 但无 units → Mock
  const sdk = { createRewardedVideoAd() { return null; } };
  const autoNoUnits = AV.createAdService({ sdk });
  assert.ok(autoNoUnits instanceof AV.MockAdService);

  // 有 units 但 sdk 不能创建激励广告 → Mock
  const autoBadSdk = AV.createAdService({ sdk: {}, units: { revive: 'u1' } });
  assert.ok(autoBadSdk instanceof AV.MockAdService);

  // 有 sdk 且能创建且有 units → TapTap
  const autoTap = AV.createAdService({ sdk, units: { revive: 'u1' } });
  assert.ok(autoTap instanceof AV.TapTapAdService);
  assert.equal(autoTap.isAvailable('revive'), true);
  assert.equal(autoTap.isAvailable('drop_protect'), false);

  // 显式 taptap 即使没有 sdk 也返回 TapTapAdService（show 时 SDK_UNAVAILABLE，不伪造成功）
  const forcedTap = AV.createAdService({ provider: 'taptap', units: { revive: 'u1' }, sdk: null });
  assert.ok(forcedTap instanceof AV.TapTapAdService);
  assert.equal(forcedTap.isAvailable('revive'), false);
  const forcedResult = await forcedTap.showRewarded('revive', {});
  assert.equal(forcedResult.status, 'failed');
  assert.equal(forcedResult.error.code, 'SDK_UNAVAILABLE');

  // auto 通过全局 tt 选择 TapTap
  globalThis.tt = sdk;
  try {
    const autoGlobal = AV.createAdService({ units: { revive: 'u1' } });
    assert.ok(autoGlobal instanceof AV.TapTapAdService);
    assert.equal(autoGlobal.isAvailable('revive'), true);

    // 未显式传 sdk 的 TapTapAdService 也会读取全局 tt
    const directGlobal = new AV.TapTapAdService({ units: { revive: 'u1' } });
    assert.equal(directGlobal.isAvailable('revive'), true);
    assert.equal(directGlobal.sdk, sdk);
  } finally {
    delete globalThis.tt;
  }

  // 显式传入 sdk:null 时不回退全局 tt
  globalThis.tt = sdk;
  try {
    const explicitNull = new AV.TapTapAdService({ units: { revive: 'u1' }, sdk: null });
    assert.equal(explicitNull.isAvailable('revive'), false);
    assert.equal(explicitNull.sdk, null);
  } finally {
    delete globalThis.tt;
  }

  // 非法 provider
  assert.throws(() => AV.createAdService({ provider: 'nope' }), /provider=nope/);
});

/* ================================================================== *
 * 六、AV.AdPolicy
 * ================================================================== */
test('AdPolicy：默认冷却 180000ms、默认限次 1/1/2，首次可请求；未知 placement', () => {
  const NOW = 5000000;
  const policy = new AV.AdPolicy({ now: () => NOW });
  assert.equal(policy.cooldownMs, 180000);
  assert.deepEqual(policy.limits, { perCheckpoint: 1, perBoss: 1, perRun: 2 });

  const state = freshAdState();
  assert.deepEqual(policy.canRequest('revive', state, { now: NOW, bossActive: false, carriedSouls: 0 }), {
    ok: true, reason: null, remainingMs: 0, message: ''
  });
  // 未传 ctx.now 时使用注入的 now
  assert.deepEqual(policy.canRequest('revive', state), {
    ok: true, reason: null, remainingMs: 0, message: ''
  });
  // 未传 ctx 也可
  assert.deepEqual(policy.canRequest('drop_protect', state), {
    ok: false, reason: 'no_souls', remainingMs: 0, message: '当前没有可守护的余火'
  });

  // 未知 placement
  assert.deepEqual(policy.canRequest('banner', state, { now: NOW }), {
    ok: false, reason: 'unknown_placement', remainingMs: 0, message: '不支持的广告位'
  });
  assert.equal(policy.canRequest(undefined, state, { now: NOW }).reason, 'unknown_placement');

  // 部分覆盖 limits，其余取默认值
  const partial = new AV.AdPolicy({ limits: { perRun: 5 } });
  assert.deepEqual(partial.limits, { perCheckpoint: 1, perBoss: 1, perRun: 5 });
});

test('AdPolicy：revive 按 检查点周期 → Boss 战 → 单局 → 冷却 的顺序检查，文案准确', () => {
  const NOW = 1000000;
  const policy = new AV.AdPolicy({ now: () => NOW });

  // 全部超限且冷却中：检查点周期优先
  let state = { lastRequestAt: NOW - 1000, runRevives: 2, checkpointCycleRevives: 1, bossReviveUsed: 1 };
  let r = policy.canRequest('revive', state, { now: NOW, bossActive: true });
  assert.deepEqual(r, {
    ok: false, reason: 'checkpoint_limit', remainingMs: 0, message: '本祭坛周期已用于复活，可在祭坛休息后重置'
  });

  // 检查点次数未满 → Boss 限制优先
  state = { lastRequestAt: NOW - 1000, runRevives: 2, checkpointCycleRevives: 0, bossReviveUsed: 1 };
  r = policy.canRequest('revive', state, { now: NOW, bossActive: true });
  assert.deepEqual(r, {
    ok: false, reason: 'boss_limit', remainingMs: 0, message: '本场 Boss 战已使用过广告复活'
  });

  // 非 Boss 战：bossReviveUsed=1 不生效 → 轮到单局限制
  r = policy.canRequest('revive', state, { now: NOW, bossActive: false });
  assert.deepEqual(r, {
    ok: false, reason: 'run_limit', remainingMs: 0, message: '本次旅程的广告复活次数已用完'
  });

  // 单局未满 → 冷却
  state = { lastRequestAt: NOW - 30000, runRevives: 1, checkpointCycleRevives: 0, bossReviveUsed: 0 };
  r = policy.canRequest('revive', state, { now: NOW, bossActive: false });
  assert.deepEqual(r, {
    ok: false, reason: 'cooldown', remainingMs: 150000, message: '广告冷却中，还剩 02:30'
  });

  // Boss 战未用过复活（bossReviveUsed=0）时不触发 Boss 限制
  state = { lastRequestAt: NOW - 30000, runRevives: 1, checkpointCycleRevives: 0, bossReviveUsed: 0 };
  r = policy.canRequest('revive', state, { now: NOW, bossActive: true });
  assert.equal(r.reason, 'cooldown');

  // 全部通过
  state = freshAdState();
  r = policy.canRequest('revive', state, { now: NOW, bossActive: true });
  assert.deepEqual(r, { ok: true, reason: null, remainingMs: 0, message: '' });
});

test('AdPolicy：冷却边界（恰好 180000ms 视为结束；差 1ms 仍冷却），自定义冷却与限次生效', () => {
  const NOW = 2000000;
  const policy = new AV.AdPolicy({ now: () => NOW });

  let state = { ...freshAdState(), lastRequestAt: NOW - 180000 };
  let r = policy.canRequest('revive', state, { now: NOW });
  assert.deepEqual(r, { ok: true, reason: null, remainingMs: 0, message: '' });

  state = { ...freshAdState(), lastRequestAt: NOW - 179999 };
  r = policy.canRequest('revive', state, { now: NOW });
  assert.deepEqual(r, { ok: false, reason: 'cooldown', remainingMs: 1, message: '广告冷却中，还剩 00:01' });

  state = { ...freshAdState(), lastRequestAt: NOW - 179000 };
  r = policy.canRequest('revive', state, { now: NOW });
  assert.equal(r.reason, 'cooldown');
  assert.equal(r.remainingMs, 1000);
  assert.equal(r.message, '广告冷却中，还剩 00:01');

  // 自定义 cooldown / limits
  const custom = new AV.AdPolicy({
    cooldownMs: 10000,
    limits: { perCheckpoint: 2, perBoss: 3, perRun: 5 },
    now: () => NOW
  });
  state = { lastRequestAt: NOW - 9999, runRevives: 0, checkpointCycleRevives: 1, bossReviveUsed: 2 };
  r = custom.canRequest('revive', state, { now: NOW, bossActive: true });
  assert.equal(r.reason, 'cooldown');
  assert.equal(r.remainingMs, 1);

  state.lastRequestAt = NOW - 10000;
  assert.equal(custom.canRequest('revive', state, { now: NOW, bossActive: true }).ok, true);

  // 自定义上限：注意在默认限制下 checkpointCycleRevives=2 会先被 checkpoint_limit 拦住
  state.checkpointCycleRevives = 2;
  assert.equal(custom.canRequest('revive', state, { now: NOW, bossActive: true }).reason, 'checkpoint_limit');
  assert.equal(policy.canRequest('revive', state, { now: NOW, bossActive: true }).reason, 'checkpoint_limit');
});

test('AdPolicy：beginRequest 通过时立即写入 lastRequestAt；失败/取消/加载失败仅 beginRequest 也计入冷却但不扣次数', () => {
  const NOW = 3000000;
  const policy = new AV.AdPolicy({ now: () => NOW });
  const state = freshAdState();

  // 冷却中 → 不通过，原样返回且不修改 lastRequestAt
  state.lastRequestAt = NOW - 1000;
  const denied = policy.beginRequest('revive', state, { now: NOW, bossActive: false, carriedSouls: 0 });
  assert.deepEqual(denied, {
    ok: false, reason: 'cooldown', remainingMs: 179000, message: '广告冷却中，还剩 02:59'
  });
  assert.equal(state.lastRequestAt, NOW - 1000);

  // 通过 → 立即写入
  state.lastRequestAt = 0;
  const ok = policy.beginRequest('revive', state, { now: NOW, bossActive: false, carriedSouls: 0 });
  assert.deepEqual(ok, { ok: true, reason: null, remainingMs: 0, message: '', requestAt: NOW });
  assert.equal(state.lastRequestAt, NOW);

  // 模拟“请求发出后失败/取消/加载失败”（只 beginRequest，不 apply）：
  // 冷却生效，但复活/守护计数不增加
  const again = policy.beginRequest('revive', state, { now: NOW + 30000, bossActive: false, carriedSouls: 0 });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'cooldown');
  assert.equal(again.remainingMs, 150000);
  assert.equal(state.lastRequestAt, NOW);
  assert.equal(state.runRevives, 0);
  assert.equal(state.checkpointCycleRevives, 0);
  assert.equal(state.bossReviveUsed, 0);

  // 冷却结束后仍可再次 beginRequest（说明失败/取消没有扣次数）
  const later = policy.beginRequest('revive', state, { now: NOW + 180000, bossActive: false, carriedSouls: 0 });
  assert.equal(later.ok, true);
  assert.equal(later.requestAt, NOW + 180000);
  assert.equal(state.lastRequestAt, NOW + 180000);
  assert.equal(state.runRevives, 0);

  // 未传 ctx.now 时使用注入的 now
  const injected = new AV.AdPolicy({ now: () => 7777777 });
  const state2 = freshAdState();
  const r2 = injected.beginRequest('revive', state2, {});
  assert.deepEqual(r2, { ok: true, reason: null, remainingMs: 0, message: '', requestAt: 7777777 });
  assert.equal(state2.lastRequestAt, 7777777);

  // 检查点次数已满 → beginRequest 返回同一拒绝对象信息，不写 lastRequestAt
  const blockedState = { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 1, bossReviveUsed: 0 };
  const blocked = policy.beginRequest('revive', blockedState, { now: NOW });
  assert.equal(blocked.reason, 'checkpoint_limit');
  assert.equal(blockedState.lastRequestAt, 0);
});

test('AdPolicy：检查点周期限 1、单局限 2、Boss 战限 1 的完整流程（含祭坛休息重置周期）', () => {
  const policy = new AV.AdPolicy();
  const state = freshAdState();
  let t = 1000000;
  const ctx = (extra) => ({ now: t, bossActive: false, carriedSouls: 0, ...extra });

  // 第 1 次复活
  let r = policy.beginRequest('revive', state, ctx());
  assert.equal(r.ok, true);
  policy.applyReviveSuccess(state, { bossActive: false });
  assert.equal(state.runRevives, 1);
  assert.equal(state.checkpointCycleRevives, 1);

  // 同检查点周期第二次 → checkpoint_limit
  t += 180000;
  r = policy.canRequest('revive', state, ctx());
  assert.equal(r.reason, 'checkpoint_limit');

  // 祭坛休息后重置 checkpointCycleRevives → 可再次请求并复活
  state.checkpointCycleRevives = 0;
  r = policy.beginRequest('revive', state, ctx());
  assert.equal(r.ok, true);
  policy.applyReviveSuccess(state, { bossActive: false });
  assert.equal(state.runRevives, 2);
  assert.equal(state.checkpointCycleRevives, 1);

  // 第三次 → 单局限 2
  t += 180000;
  state.checkpointCycleRevives = 0;
  r = policy.canRequest('revive', state, ctx());
  assert.equal(r.reason, 'run_limit');

  // Boss 战限 1（仅 bossActive 时生效）
  const bossState = freshAdState();
  const bctx = (active) => ({ now: t, bossActive: active, carriedSouls: 0 });
  r = policy.beginRequest('revive', bossState, bctx(true));
  assert.equal(r.ok, true);
  policy.applyReviveSuccess(bossState, { bossActive: true });
  assert.deepEqual(bossState, { lastRequestAt: t, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 1 });

  t += 180000;
  bossState.checkpointCycleRevives = 0;
  r = policy.canRequest('revive', bossState, bctx(true));
  assert.equal(r.reason, 'boss_limit');
  assert.equal(r.message, '本场 Boss 战已使用过广告复活');
  // 非 Boss 状态不受 bossReviveUsed 限制
  assert.equal(policy.canRequest('revive', bossState, bctx(false)).ok, true);
});

test('AdPolicy：applyReviveSuccess 原地累加 runRevives/checkpointCycleRevives，仅 bossActive 时累加 bossReviveUsed', () => {
  const policy = new AV.AdPolicy();
  const state = freshAdState();

  const returned = policy.applyReviveSuccess(state, { bossActive: false });
  assert.equal(returned, state);
  assert.deepEqual(state, { lastRequestAt: 0, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 0 });

  policy.applyReviveSuccess(state, { bossActive: true });
  assert.deepEqual(state, { lastRequestAt: 0, runRevives: 2, checkpointCycleRevives: 2, bossReviveUsed: 1 });

  // 缺字段的存档也能工作
  const sparse = { lastRequestAt: 0 };
  policy.applyReviveSuccess(sparse, { bossActive: true });
  assert.deepEqual(sparse, { lastRequestAt: 0, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 1 });
  assert.equal(policy.canRequest('revive', sparse, { now: 0 }).reason, 'checkpoint_limit');

  // 不传 ctx 时按非 Boss 处理
  const state2 = freshAdState();
  policy.applyReviveSuccess(state2);
  assert.deepEqual(state2, { lastRequestAt: 0, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 0 });
});

test('AdPolicy：drop_protect 无余火拒绝、受 180s 冷却限制、不占 revive 配额，applyDropProtectSuccess 不改计数', () => {
  const NOW = 4000000;
  const policy = new AV.AdPolicy({ now: () => NOW });
  const state = freshAdState();

  let r = policy.canRequest('drop_protect', state, { now: NOW, carriedSouls: 0 });
  assert.deepEqual(r, { ok: false, reason: 'no_souls', remainingMs: 0, message: '当前没有可守护的余火' });
  r = policy.canRequest('drop_protect', state, { now: NOW });
  assert.deepEqual(r, { ok: false, reason: 'no_souls', remainingMs: 0, message: '当前没有可守护的余火' });
  r = policy.canRequest('drop_protect', state, { now: NOW, carriedSouls: 3 });
  assert.deepEqual(r, { ok: true, reason: null, remainingMs: 0, message: '' });

  // revive 配额已全部用尽、冷却也已结束 → drop_protect 仍可请求
  state.runRevives = 2;
  state.checkpointCycleRevives = 1;
  state.bossReviveUsed = 1;
  state.lastRequestAt = NOW - 180000;
  r = policy.beginRequest('drop_protect', state, { now: NOW, bossActive: true, carriedSouls: 2 });
  assert.deepEqual(r, { ok: true, reason: null, remainingMs: 0, message: '', requestAt: NOW });
  assert.equal(state.lastRequestAt, NOW);
  // revive 仍然被检查点周期限制
  assert.equal(policy.canRequest('revive', state, { now: NOW, bossActive: true, carriedSouls: 2 }).reason, 'checkpoint_limit');

  // drop_protect 同样受 180 秒冷却约束
  r = policy.canRequest('drop_protect', state, { now: NOW + 5000, carriedSouls: 2 });
  assert.deepEqual(r, { ok: false, reason: 'cooldown', remainingMs: 175000, message: '广告冷却中，还剩 02:55' });
  // 冷却恰好结束的边界
  assert.equal(policy.canRequest('drop_protect', state, { now: NOW + 180000, carriedSouls: 2 }).ok, true);
  // 无余火优先于冷却
  assert.equal(policy.canRequest('drop_protect', state, { now: NOW + 5000, carriedSouls: 0 }).reason, 'no_souls');

  // applyDropProtectSuccess 不改动任何计数/冷却
  const before = { ...state };
  const returned = policy.applyDropProtectSuccess(state);
  assert.equal(returned, state);
  assert.deepEqual(state, before);
  assert.equal(state.runRevives, 2);
  assert.equal(state.checkpointCycleRevives, 1);
  assert.equal(state.bossReviveUsed, 1);
  assert.equal(state.lastRequestAt, NOW);
  // 只 beginRequest 不 apply 的情况：冷却生效、计数不变
  const s2 = freshAdState();
  const req = policy.beginRequest('drop_protect', s2, { now: NOW, carriedSouls: 1 });
  assert.equal(req.ok, true);
  assert.deepEqual(s2, { lastRequestAt: NOW, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 });
  assert.equal(policy.canRequest('drop_protect', s2, { now: NOW + 1000, carriedSouls: 1 }).reason, 'cooldown');
});

test('AdPolicy.countdownText：向上取整秒并格式化为 MM:SS（静态与实例方法均可用）', () => {
  const policy = new AV.AdPolicy();
  const cases = [
    [0, '00:00'],
    [-100, '00:00'],
    [1, '00:01'],
    [999, '00:01'],
    [1000, '00:01'],
    [1001, '00:02'],
    [59000, '00:59'],
    [60000, '01:00'],
    [60001, '01:01'],
    [125000, '02:05'],
    [180000, '03:00'],
    [3599999, '60:00'],
    [3600000, '60:00'],
    [6000000, '100:00']
  ];
  for (const [ms, expected] of cases) {
    assert.equal(AV.AdPolicy.countdownText(ms), expected, 'static ' + ms);
    assert.equal(policy.countdownText(ms), expected, 'instance ' + ms);
  }
  assert.equal(AV.AdPolicy.countdownText('abc'), '00:00');
});

/* ================================================================== *
 * 七、AV.ReviveFSM
 * ================================================================== */
test('ReviveFSM：初始状态与完整成功路径 ALIVE→DEAD→OFFER_REVIVE→AD_PLAYING→REVIVE→ALIVE', () => {
  assert.deepEqual(AV.REVIVE_STATES, {
    ALIVE: 'ALIVE',
    DEAD: 'DEAD',
    OFFER_REVIVE: 'OFFER_REVIVE',
    AD_PLAYING: 'AD_PLAYING',
    REVIVE: 'REVIVE',
    CHECKPOINT: 'CHECKPOINT'
  });

  const changes = [];
  const fsm = new AV.ReviveFSM({
    onChange: (ev) => changes.push({
      from: ev.from,
      to: ev.to,
      event: ev.event,
      offer: ev.context.offer,
      ad: ev.context.ad,
      result: ev.context.result,
      error: ev.context.error
    })
  });
  assert.equal(fsm.state, 'ALIVE');
  assert.deepEqual(fsm.history, []);
  assert.deepEqual(fsm.context, { offer: null, ad: null, result: null, error: null });

  const offer = { x: 10, carriedSouls: 5, bossActive: true };
  assert.equal(fsm.die(offer), 'OFFER_REVIVE');
  assert.equal(fsm.state, 'OFFER_REVIVE');
  assert.equal(fsm.context.offer, offer);
  assert.deepEqual(fsm.context.ad, null);
  assert.deepEqual(fsm.context.result, null);
  assert.deepEqual(fsm.context.error, null);
  assert.deepEqual(fsm.history.map((h) => [h.from, h.to, h.event]), [
    ['ALIVE', 'DEAD', 'die'],
    ['DEAD', 'OFFER_REVIVE', 'offer']
  ]);
  assert.equal(typeof fsm.history[0].at, 'number');
  assert.equal(typeof fsm.history[1].at, 'number');
  // onChange 分别收到 DEAD、OFFER_REVIVE 两次
  assert.deepEqual(changes.map((c) => [c.from, c.to, c.event]), [
    ['ALIVE', 'DEAD', 'die'],
    ['DEAD', 'OFFER_REVIVE', 'offer']
  ]);
  assert.equal(changes[0].offer, offer);
  assert.equal(changes[1].offer, offer);

  assert.equal(fsm.beginAd('revive'), 'AD_PLAYING');
  assert.equal(fsm.state, 'AD_PLAYING');
  assert.deepEqual(fsm.context.ad, { placement: 'revive' });
  assert.deepEqual(changes[changes.length - 1], {
    from: 'OFFER_REVIVE',
    to: 'AD_PLAYING',
    event: 'beginAd',
    offer,
    ad: { placement: 'revive' },
    result: null,
    error: null
  });

  assert.equal(fsm.adSuccess({ status: 'completed', provider: 'mock' }), 'REVIVE');
  assert.equal(fsm.state, 'REVIVE');
  assert.deepEqual(fsm.context.result, { outcome: 'revive', reason: 'ad' });

  assert.equal(fsm.respawnComplete(), 'ALIVE');
  assert.equal(fsm.state, 'ALIVE');
  assert.equal(fsm.context.ad, null);
  assert.equal(fsm.context.result, null);
  assert.equal(fsm.context.error, null);
  assert.equal(fsm.context.offer, offer, '按规格 respawnComplete 只清空 ad/result/error');

  assert.equal(changes.length, 5);
  assert.deepEqual(fsm.history.map((h) => [h.from, h.to, h.event]), [
    ['ALIVE', 'DEAD', 'die'],
    ['DEAD', 'OFFER_REVIVE', 'offer'],
    ['OFFER_REVIVE', 'AD_PLAYING', 'beginAd'],
    ['AD_PLAYING', 'REVIVE', 'adSuccess'],
    ['REVIVE', 'ALIVE', 'respawnComplete']
  ]);

  // die() 不传 payload 时 offer 为 {}
  const fsm2 = new AV.ReviveFSM();
  fsm2.die();
  assert.deepEqual(fsm2.context.offer, {});
});

test('ReviveFSM：广告失败/取消回到 OFFER_REVIVE，保留 offer、清空 ad、记录 error，之后选 CHECKPOINT', () => {
  for (const kind of ['fail', 'cancel']) {
    const method = kind === 'fail' ? 'adFail' : 'adCancel';
    const fsm = new AV.ReviveFSM();
    const offer = { x: 1, carriedSouls: 0, bossActive: false };
    fsm.die(offer);
    fsm.beginAd('revive');
    const result = { status: kind === 'fail' ? 'failed' : 'cancelled', error: { code: 'X' }, extra: 1 };

    assert.equal(fsm[method](result), 'OFFER_REVIVE');
    assert.equal(fsm.state, 'OFFER_REVIVE');
    assert.equal(fsm.context.offer, offer, '必须保留 offer');
    assert.equal(fsm.context.ad, null, '必须清空 ad');
    assert.equal(fsm.context.result, null);
    assert.deepEqual(fsm.context.error, { kind, status: result.status, error: { code: 'X' }, extra: 1 });

    const last = fsm.history[fsm.history.length - 1];
    assert.deepEqual([last.from, last.to, last.event], ['AD_PLAYING', 'OFFER_REVIVE', method]);

    // 失败后可以重试广告
    assert.equal(fsm.beginAd('revive'), 'AD_PLAYING');
    assert.equal(fsm.context.error, null, '重新开始广告时清空上一次 error');
    assert.equal(fsm.adSuccess({}), 'REVIVE');
    assert.equal(fsm.context.error, null);
    assert.deepEqual(fsm.context.result, { outcome: 'revive', reason: 'ad' });
    fsm.reset();

    // 再走一次失败/取消 → 选择回到祭坛
    fsm.die(offer);
    fsm.beginAd('revive');
    fsm[method](result);
    assert.deepEqual(fsm.context.error, { kind, status: result.status, error: { code: 'X' }, extra: 1 });
    assert.equal(fsm.chooseCheckpoint({ gold: 30 }), 'CHECKPOINT');
    assert.equal(fsm.state, 'CHECKPOINT');
    assert.deepEqual(fsm.context.result, { outcome: 'checkpoint', reason: 'player_choice', gold: 30 });
    assert.equal(fsm.context.error, null);
    assert.equal(fsm.respawnComplete(), 'ALIVE');
  }
});

test('ReviveFSM：adFail()/adCancel() 不传参数时 error.kind 仍正确', () => {
  const failFsm = new AV.ReviveFSM();
  failFsm.die({});
  failFsm.beginAd('revive');
  failFsm.adFail();
  assert.deepEqual(failFsm.context.error, { kind: 'fail' });
  assert.equal(failFsm.state, 'OFFER_REVIVE');

  const cancelFsm = new AV.ReviveFSM();
  cancelFsm.die({});
  cancelFsm.beginAd('drop_protect');
  cancelFsm.adCancel();
  assert.deepEqual(cancelFsm.context.error, { kind: 'cancel' });
  assert.equal(cancelFsm.state, 'OFFER_REVIVE');
});

test('ReviveFSM：drop_protect 广告成功直接进入 CHECKPOINT，respawnComplete 回到 ALIVE', () => {
  const changes = [];
  const fsm = new AV.ReviveFSM({ onChange: (ev) => changes.push(ev) });
  fsm.die({ carriedSouls: 4, bossActive: false });
  assert.equal(fsm.beginAd('drop_protect'), 'AD_PLAYING');
  assert.deepEqual(fsm.context.ad, { placement: 'drop_protect' });

  assert.equal(fsm.adSuccess({ status: 'completed' }), 'CHECKPOINT');
  assert.equal(fsm.state, 'CHECKPOINT');
  assert.deepEqual(fsm.context.result, { outcome: 'checkpoint', reason: 'drop_protected' });

  const successEvent = changes.find((e) => e.event === 'adSuccess');
  assert.equal(successEvent.from, 'AD_PLAYING');
  assert.equal(successEvent.to, 'CHECKPOINT');
  assert.equal(successEvent.context.result.reason, 'drop_protected');

  assert.equal(fsm.respawnComplete(), 'ALIVE');
  assert.equal(fsm.state, 'ALIVE');
  assert.equal(fsm.context.ad, null);
  assert.equal(fsm.context.result, null);
});

test('ReviveFSM：chooseCheckpoint 允许 OFFER_REVIVE 与 DEAD，payload 合并进 result 且不覆盖默认 reason', () => {
  const fsm = new AV.ReviveFSM();
  fsm.die({ x: 1 });
  assert.equal(fsm.chooseCheckpoint({ checkpointId: 'cp-2' }), 'CHECKPOINT');
  assert.equal(fsm.state, 'CHECKPOINT');
  assert.deepEqual(fsm.context.result, { outcome: 'checkpoint', reason: 'player_choice', checkpointId: 'cp-2' });
  assert.equal(fsm.respawnComplete(), 'ALIVE');

  // 正常 API 下 die() 会自动离开 DEAD；这里直接构造 DEAD 以验证规则允许 DEAD → CHECKPOINT
  const deadFsm = new AV.ReviveFSM();
  deadFsm.state = AV.REVIVE_STATES.DEAD;
  assert.equal(deadFsm.chooseCheckpoint(), 'CHECKPOINT');
  assert.deepEqual(deadFsm.context.result, { outcome: 'checkpoint', reason: 'player_choice' });
  assert.equal(deadFsm.respawnComplete(), 'ALIVE');
});

test('ReviveFSM：所有非法迁移均抛错（信息含 from/to/event）且状态、context、history 不变', () => {
  const states = ['ALIVE', 'DEAD', 'OFFER_REVIVE', 'AD_PLAYING', 'REVIVE', 'CHECKPOINT'];

  // die：仅 ALIVE 合法
  for (const st of states.filter((s) => s !== 'ALIVE')) {
    const fsm = fsmAt(st);
    const before = { state: fsm.state, history: fsm.history.length, context: JSON.stringify(fsm.context) };
    assert.throws(() => fsm.die({ x: 1 }), (err) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /from=/);
      assert.match(err.message, /to=/);
      assert.match(err.message, /event=die/);
      assert.ok(err.message.includes('from=' + st), '错误信息应含当前 from 状态');
      return true;
    }, 'die from ' + st);
    assert.equal(fsm.state, before.state);
    assert.equal(fsm.history.length, before.history);
    assert.equal(JSON.stringify(fsm.context), before.context);
  }

  // beginAd：仅 OFFER_REVIVE 合法
  for (const st of states.filter((s) => s !== 'OFFER_REVIVE')) {
    const fsm = fsmAt(st);
    const before = { state: fsm.state, history: fsm.history.length, context: JSON.stringify(fsm.context) };
    assert.throws(() => fsm.beginAd('revive'), (err) => {
      assert.match(err.message, /from=/);
      assert.match(err.message, /to=AD_PLAYING/);
      assert.match(err.message, /event=beginAd/);
      assert.ok(err.message.includes('from=' + st));
      return true;
    }, 'beginAd from ' + st);
    assert.equal(fsm.state, before.state);
    assert.equal(fsm.history.length, before.history);
    assert.equal(JSON.stringify(fsm.context), before.context);
  }

  // beginAd：placement 非法也抛错且不改变状态/context
  for (const bad of ['banner', '', undefined, null, 'REVIVE', 'drop-protect', 'revive ']) {
    const fsm = fsmAt('OFFER_REVIVE');
    const beforeCtx = JSON.stringify(fsm.context);
    const beforeHistory = fsm.history.length;
    assert.throws(() => fsm.beginAd(bad), (err) => {
      assert.match(err.message, /placement=/);
      assert.match(err.message, /from=OFFER_REVIVE/);
      assert.match(err.message, /to=AD_PLAYING/);
      assert.match(err.message, /event=beginAd/);
      return true;
    }, 'beginAd(' + String(bad) + ') should throw');
    assert.equal(fsm.state, 'OFFER_REVIVE');
    assert.equal(JSON.stringify(fsm.context), beforeCtx);
    assert.equal(fsm.history.length, beforeHistory);
  }

  // adSuccess / adFail / adCancel：仅 AD_PLAYING 合法
  for (const method of ['adSuccess', 'adFail', 'adCancel']) {
    for (const st of states.filter((s) => s !== 'AD_PLAYING')) {
      const fsm = fsmAt(st);
      const before = { state: fsm.state, history: fsm.history.length, context: JSON.stringify(fsm.context) };
      assert.throws(() => fsm[method]({ status: 'x' }), (err) => {
        assert.match(err.message, /from=/);
        assert.match(err.message, /to=/);
        assert.match(err.message, new RegExp('event=' + method));
        assert.ok(err.message.includes('from=' + st));
        return true;
      }, method + ' from ' + st);
      assert.equal(fsm.state, before.state);
      assert.equal(fsm.history.length, before.history);
      assert.equal(JSON.stringify(fsm.context), before.context);
    }
  }

  // chooseCheckpoint：仅 OFFER_REVIVE / DEAD 合法
  for (const st of ['ALIVE', 'AD_PLAYING', 'REVIVE', 'CHECKPOINT']) {
    const fsm = fsmAt(st);
    const before = { state: fsm.state, history: fsm.history.length, context: JSON.stringify(fsm.context) };
    assert.throws(() => fsm.chooseCheckpoint({ x: 1 }), (err) => {
      assert.match(err.message, /from=/);
      assert.match(err.message, /to=CHECKPOINT/);
      assert.match(err.message, /event=chooseCheckpoint/);
      assert.ok(err.message.includes('from=' + st));
      return true;
    }, 'chooseCheckpoint from ' + st);
    assert.equal(fsm.state, before.state);
    assert.equal(fsm.history.length, before.history);
    assert.equal(JSON.stringify(fsm.context), before.context);
  }

  // respawnComplete：仅 REVIVE / CHECKPOINT 合法
  for (const st of ['ALIVE', 'DEAD', 'OFFER_REVIVE', 'AD_PLAYING']) {
    const fsm = fsmAt(st);
    const before = { state: fsm.state, history: fsm.history.length, context: JSON.stringify(fsm.context) };
    assert.throws(() => fsm.respawnComplete(), (err) => {
      assert.match(err.message, /from=/);
      assert.match(err.message, /to=ALIVE/);
      assert.match(err.message, /event=respawnComplete/);
      assert.ok(err.message.includes('from=' + st));
      return true;
    }, 'respawnComplete from ' + st);
    assert.equal(fsm.state, before.state);
    assert.equal(fsm.history.length, before.history);
    assert.equal(JSON.stringify(fsm.context), before.context);
  }

  // 额外：在 OFFER_REVIVE 下重复 beginAd / 在 AD_PLAYING 下再次 beginAd 等均被拦住
  const playing = fsmAt('AD_PLAYING');
  assert.throws(() => playing.beginAd('drop_protect'), /event=beginAd/);
  assert.equal(playing.state, 'AD_PLAYING');
  assert.deepEqual(playing.context.ad, { placement: 'revive' });
});

test('ReviveFSM：respawnComplete 允许 REVIVE / CHECKPOINT，并清空 ad/result/error', () => {
  for (const st of ['REVIVE', 'CHECKPOINT']) {
    const fsm = fsmAt(st);
    assert.ok(fsm.context.result, st + ' 应有 result');
    assert.equal(fsm.respawnComplete(), 'ALIVE');
    assert.equal(fsm.state, 'ALIVE');
    assert.equal(fsm.context.ad, null);
    assert.equal(fsm.context.result, null);
    assert.equal(fsm.context.error, null);
    const last = fsm.history[fsm.history.length - 1];
    assert.deepEqual([last.from, last.to, last.event], [st, 'ALIVE', 'respawnComplete']);
  }
});

test('ReviveFSM：reset 可从任意状态回到 ALIVE、清空 context，history 记录 reset（含从 ALIVE 重置）', () => {
  for (const st of ['ALIVE', 'DEAD', 'OFFER_REVIVE', 'AD_PLAYING', 'REVIVE', 'CHECKPOINT']) {
    const changes = [];
    const fsm = fsmAt(st, { onChange: (ev) => changes.push(ev) });
    // 人为填充 context，验证 reset 清空所有字段
    fsm.context.offer = fsm.context.offer || { x: 1 };
    if (st === 'OFFER_REVIVE') fsm.context.error = { kind: 'fail' };

    assert.equal(fsm.reset(), 'ALIVE');
    assert.equal(fsm.state, 'ALIVE');
    assert.deepEqual(fsm.context, { offer: null, ad: null, result: null, error: null });
    const last = fsm.history[fsm.history.length - 1];
    assert.deepEqual([last.from, last.to, last.event], [st, 'ALIVE', 'reset']);
    assert.equal(changes[changes.length - 1].event, 'reset');
    assert.equal(changes[changes.length - 1].to, 'ALIVE');
    assert.deepEqual(changes[changes.length - 1].context, { offer: null, ad: null, result: null, error: null });

    // ALIVE 下 reset 也允许（任意状态 → ALIVE）
    assert.equal(fsm.reset(), 'ALIVE');
    const last2 = fsm.history[fsm.history.length - 1];
    assert.deepEqual([last2.from, last2.to, last2.event], ['ALIVE', 'ALIVE', 'reset']);
  }
});

test('ReviveFSM：onChange 内抛错不破坏状态一致性，且不影响后续迁移', () => {
  let calls = 0;
  const seen = [];
  const fsm = new AV.ReviveFSM({
    onChange: (ev) => {
      calls += 1;
      // onChange 被调用时状态与 history 应已更新
      seen.push([ev.to, fsm.state, fsm.history[fsm.history.length - 1].to]);
      if (calls === 1) throw new Error('ui boom');
    }
  });

  assert.doesNotThrow(() => fsm.die({ x: 1 }));
  assert.equal(fsm.state, 'OFFER_REVIVE');
  assert.deepEqual(fsm.history.map((h) => [h.from, h.to]), [['ALIVE', 'DEAD'], ['DEAD', 'OFFER_REVIVE']]);
  assert.equal(calls, 2, '第一次 onChange 抛错后第二次迁移仍应触发 onChange');
  assert.deepEqual(seen, [['DEAD', 'DEAD', 'DEAD'], ['OFFER_REVIVE', 'OFFER_REVIVE', 'OFFER_REVIVE']]);

  // 后续迁移正常
  assert.equal(fsm.beginAd('revive'), 'AD_PLAYING');
  assert.equal(fsm.adSuccess(), 'REVIVE');
  assert.equal(fsm.respawnComplete(), 'ALIVE');
  assert.equal(calls, 5);
  assert.equal(fsm.state, 'ALIVE');
  assert.deepEqual(fsm.history.map((h) => h.to), ['DEAD', 'OFFER_REVIVE', 'AD_PLAYING', 'REVIVE', 'ALIVE']);
});

test('ReviveFSM：history 记录 {from,to,event,at}，可注入 now 时钟；onChange 每次迁移恰好调用一次', () => {
  let t = 1000;
  const calls = [];
  const fsm = new AV.ReviveFSM({
    now: () => t,
    onChange: (ev) => calls.push(ev)
  });
  fsm.die({});
  t = 2000;
  fsm.beginAd('revive');
  t = 3000;
  fsm.adSuccess();
  t = 4000;
  fsm.respawnComplete();

  assert.deepEqual(fsm.history, [
    { from: 'ALIVE', to: 'DEAD', event: 'die', at: 1000 },
    { from: 'DEAD', to: 'OFFER_REVIVE', event: 'offer', at: 1000 },
    { from: 'OFFER_REVIVE', to: 'AD_PLAYING', event: 'beginAd', at: 2000 },
    { from: 'AD_PLAYING', to: 'REVIVE', event: 'adSuccess', at: 3000 },
    { from: 'REVIVE', to: 'ALIVE', event: 'respawnComplete', at: 4000 }
  ]);
  assert.equal(calls.length, 5);
  assert.deepEqual(calls.map((c) => [c.from, c.to, c.event]), [
    ['ALIVE', 'DEAD', 'die'],
    ['DEAD', 'OFFER_REVIVE', 'offer'],
    ['OFFER_REVIVE', 'AD_PLAYING', 'beginAd'],
    ['AD_PLAYING', 'REVIVE', 'adSuccess'],
    ['REVIVE', 'ALIVE', 'respawnComplete']
  ]);
  for (const ev of calls) {
    assert.equal(typeof ev.context, 'object');
    assert.ok(ev.context);
  }
});
