/**
 * tests/run.js — 零依赖单元测试运行器。
 * 运行：node tests/run.js
 * 覆盖 GDD v1 验收标准（第 7 节）中的核心规则：
 * 遮挡判定 / 3 的倍数 / 满槽先消后判 / 撤销规则 / 洗牌类型总数不变 / 星级计算 /
 * 提示 / 移出 / 存档 / 10 关配置正确性 / 引擎级胜负与道具流程。
 */
'use strict';

const results = { pass: 0, fail: 0, failures: [] };
let currentFile = '';

global.__register = function (name, fn) {
  const label = (currentFile ? currentFile + ' :: ' : '') + name;
  try {
    fn();
    results.pass++;
    console.log('  ok  ' + name);
  } catch (e) {
    results.fail++;
    results.failures.push({ label, error: e });
    console.log('  FAIL ' + name + '\n       ' + (e && e.message ? e.message : e));
  }
};

global.__file = function (name) {
  currentFile = name;
  console.log('\n[' + name + ']');
};

require('./test-core.js');
require('./test-engine.js');

console.log('\n========================================');
console.log('通过 ' + results.pass + ' / ' + (results.pass + results.fail));
if (results.failures.length) {
  console.log('\n失败用例：');
  for (const f of results.failures) {
    console.log(' - ' + f.label);
    console.log('   ' + (f.error && f.error.stack ? f.error.stack.split('\n').slice(0, 4).join('\n   ') : f.error));
  }
  process.exit(1);
} else {
  console.log('全部通过 ✓');
  process.exit(0);
}