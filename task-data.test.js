const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTasks, escapeAttribute } = require('./script.js');

// 这组测试不打开浏览器，只验证“任务数据本身是否符合规则”。
// 每次修复数据相关 bug 后，可以在这里添加一个最小例子防止问题再次出现。
test('normalizeTasks filters malformed tasks and prevents skipped levels', function () {
  const tasks = normalizeTasks([
    { text: 'invalid level', level: 3, done: false },
    { text: 'root', level: 2, done: false },
    { text: 'child', level: 2, done: true },
    { text: 'grandchild', level: 2, done: false },
    { text: 42, level: 0, done: false }
  ]);

  assert.deepEqual(tasks, [
    { text: 'root', level: 0, done: false },
    { text: 'child', level: 1, done: true },
    { text: 'grandchild', level: 2, done: false }
  ]);
});

test('escapeAttribute preserves literal text in input attributes', function () {
  assert.equal(escapeAttribute('A & "B" < C'), 'A &amp; &quot;B&quot; &lt; C');
});

test('normalizeTasks keeps a valid level for an appended list', function () {
  const current = [
    { text: 'root', level: 0, done: false },
    { text: 'child', level: 1, done: false }
  ];
  const imported = [
    { text: 'deep item', level: 2, done: false },
    { text: 'root 2', level: 0, done: false }
  ];

  assert.deepEqual(normalizeTasks(current.concat(imported)), [
    { text: 'root', level: 0, done: false },
    { text: 'child', level: 1, done: false },
    { text: 'deep item', level: 2, done: false },
    { text: 'root 2', level: 0, done: false }
  ]);
});

test('normalizeTasks drops blank task text', function () {
  assert.deepEqual(normalizeTasks([
    { text: '', level: 0, done: false },
    { text: 'root', level: 0, done: false }
  ]), [
    { text: 'root', level: 0, done: false }
  ]);
});

test('normalizeTasks converts line breaks to spaces for Markdown round trips', function () {
  assert.deepEqual(normalizeTasks([
    { text: '第一行\n第二行\r\n第三行', level: 0, done: false }
  ]), [
    { text: '第一行 第二行 第三行', level: 0, done: false }
  ]);
});

test('normalizeTasks retains independent sibling groups', function () {
  assert.deepEqual(normalizeTasks([
    { text: 'root A', level: 0, done: false },
    { text: 'A child 1', level: 1, done: false },
    { text: 'A child 2', level: 1, done: false },
    { text: 'root B', level: 0, done: false },
    { text: 'B child 1', level: 1, done: false }
  ]), [
    { text: 'root A', level: 0, done: false },
    { text: 'A child 1', level: 1, done: false },
    { text: 'A child 2', level: 1, done: false },
    { text: 'root B', level: 0, done: false },
    { text: 'B child 1', level: 1, done: false }
  ]);
});
