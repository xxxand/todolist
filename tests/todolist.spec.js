const { test, expect } = require('@playwright/test');

// 每条测试都从同一个干净页面开始。tasks 参数可以预先塞入 localStorage，快速构造层级场景。
async function reset(page, tasks) {
  await page.goto('/');
  await page.evaluate(function (savedTasks) {
    localStorage.clear();
    if (savedTasks) localStorage.setItem('todolist-state', JSON.stringify(savedTasks));
  }, tasks);
  await page.reload();
}

async function addTask(page, text, options) {
  // 模拟真实用户：在最底部空行输入文字，再按 Enter 提交。
  const input = page.locator('.empty-row .text-input');
  if (options && options.done) await page.locator('.empty-row .box').check();
  await input.fill(text);
  await input.press('Enter');
}

async function importJson(page, tasks) {
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('#importBtn').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'tasks.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(tasks))
  });
}

test.beforeEach(async function ({ page }) {
  await reset(page);
});

// 下面每条 test 都是一份可重复执行的“用户操作说明”，同时防止修复过的 bug 重新出现。
test('creates and persists a completed task', async function ({ page }) {
  await addTask(page, '已完成任务', { done: true });
  await expect(page.locator('.row[data-index="0"]')).toHaveClass(/done/);
  await expect(page.locator('.row[data-index="0"] .box')).toBeChecked();
  await page.reload();
  await expect(page.locator('.row[data-index="0"] .text-input')).toHaveValue('已完成任务');
  await expect(page.locator('.row[data-index="0"] .box')).toBeChecked();
});

test('creates a completed task through keyboard navigation', async function ({ page }) {
  const input = page.locator('.empty-row .text-input');
  await input.fill('键盘完成任务');
  await input.press('Shift+Tab');
  const box = page.locator('.empty-row .box');
  await expect(box).toBeFocused();
  await box.press(' ');
  await page.locator('.empty-row .text-input').press('Enter');
  await expect(page.locator('.row[data-index="0"] .box')).toBeChecked();
});

test('clearing a parent task removes its descendants', async function ({ page }) {
  await reset(page, [
    { text: '父任务', level: 0, done: false },
    { text: '子任务', level: 1, done: false },
    { text: '孙任务', level: 2, done: false },
    { text: '另一任务', level: 0, done: false }
  ]);
  const parent = page.locator('.row[data-index="0"] .text-input');
  await parent.fill('');
  await parent.press('Enter');
  await expect(page.locator('.row[data-index="0"] .text-input')).toHaveValue('另一任务');
  await expect(page.locator('.row[data-index="1"]')).toHaveCount(0);
});

test('clearing a task then clicking delete does not affect its successor', async function ({ page }) {
  await reset(page, [
    { text: '待删除任务', level: 0, done: false },
    { text: '保留任务', level: 0, done: false }
  ]);
  const input = page.locator('.row[data-index="0"] .text-input');
  await input.fill('');
  await page.locator('.row[data-index="0"] .del').click();
  await expect(page.locator('.row[data-index="0"] .text-input')).toHaveValue('保留任务');
  await expect(page.locator('.row[data-index="1"]')).toHaveCount(0);
});

test('keyboard completion keeps checkbox focus', async function ({ page }) {
  await addTask(page, '焦点任务');
  const box = page.locator('.row[data-index="0"] .box');
  await box.focus();
  await box.press(' ');
  await expect(box).toBeFocused();
  await expect(box).toBeChecked();
});

test('does not create skipped hierarchy levels', async function ({ page }) {
  await addTask(page, '一级任务');
  const input = page.locator('.empty-row .text-input');
  await input.press('Tab');
  await input.press('Tab');
  await input.fill('新增任务');
  await input.press('Enter');
  await expect(page.locator('.row[data-index="1"]')).toHaveClass(/level-0|level-1/);
  await expect(page.locator('.row[data-index="1"]')).not.toHaveClass(/level-2/);
});

test('does not relevel a task that owns descendants', async function ({ page }) {
  await reset(page, [
    { text: '一级 A', level: 0, done: false },
    { text: '一级 B', level: 0, done: false },
    { text: 'B 二级任务', level: 1, done: false }
  ]);
  const parent = page.locator('.row[data-index="1"] .text-input');
  await parent.press('Tab');
  await expect(page.locator('.row[data-index="1"]')).toHaveClass(/level-0/);
  await expect(page.locator('.row[data-index="2"]')).toHaveClass(/level-1/);
});

test('dragging a second-level block cannot cross root boundaries', async function ({ page }) {
  await reset(page, [
    { text: '一级 A', level: 0, done: false },
    { text: 'A 二级 1', level: 1, done: false },
    { text: 'A 二级 2', level: 1, done: false },
    { text: '一级 B', level: 0, done: false },
    { text: 'B 二级 1', level: 1, done: false }
  ]);
  const source = page.locator('.row[data-index="1"] .drag');
  const target = page.locator('.row[data-index="4"]');
  await source.dragTo(target);
  await expect(page.locator('.row[data-index="1"] .text-input')).toHaveValue('A 二级 1');
  await expect(page.locator('.row[data-index="4"] .text-input')).toHaveValue('B 二级 1');
});

test('keyboard ordering moves a second-level task only among siblings', async function ({ page }) {
  await reset(page, [
    { text: '一级 A', level: 0, done: false },
    { text: 'A 二级 1', level: 1, done: false },
    { text: 'A 二级 2', level: 1, done: false },
    { text: '一级 B', level: 0, done: false },
    { text: 'B 二级 1', level: 1, done: false }
  ]);
  const handle = page.locator('.row[data-index="2"] .drag');
  await handle.focus();
  await handle.press(' ');
  await handle.press('ArrowUp');
  await expect(page.locator('.row[data-index="1"] .text-input')).toHaveValue('A 二级 2');
  await expect(page.locator('.row[data-index="4"] .text-input')).toHaveValue('B 二级 1');
});

test('normalizes malformed stored data', async function ({ page }) {
  await reset(page, [{ text: '跳级任务', level: 2, done: false }, { text: 42, level: 0, done: false }]);
  await expect(page.locator('.row[data-index="0"]')).toHaveClass(/level-0/);
  await expect(page.locator('.row[data-index="1"]')).toHaveCount(0);
});

test('handles import conflict choices and restores focus after cancellation', async function ({ page }) {
  await reset(page, [{ text: '现有任务', level: 0, done: false }]);
  const imported = [
    { text: '导入一级', level: 0, done: false },
    { text: '导入二级', level: 1, done: true }
  ];

  await importJson(page, imported);
  await expect(page.locator('#modalMask')).toBeVisible();
  await page.locator('#modalCancel').click();
  await expect(page.locator('#importBtn')).toBeFocused();
  await expect(page.locator('.row[data-index="0"] .text-input')).toHaveValue('现有任务');

  await importJson(page, imported);
  await page.locator('#modalAppend').click();
  await expect(page.locator('.row[data-index="1"] .text-input')).toHaveValue('导入一级');
  await expect(page.locator('.row[data-index="2"] .text-input')).toHaveValue('导入二级');
  await expect(page.locator('.row[data-index="2"] .box')).toBeChecked();

  await importJson(page, [{ text: '覆盖任务', level: 0, done: false }]);
  await page.locator('#modalOverwrite').click();
  await expect(page.locator('.row[data-index="0"] .text-input')).toHaveValue('覆盖任务');
  await expect(page.locator('.row[data-index="1"]')).toHaveCount(0);
});

test('does not overflow on a mobile viewport', async function ({ page }) {
  await page.setViewportSize({ width: 375, height: 667 });
  await reset(page, [{ text: '移动端任务', level: 0, done: false }]);
  await expect(page.locator('#list')).toBeVisible();
  expect(await page.evaluate(function () {
    return document.documentElement.scrollWidth <= window.innerWidth;
  })).toBe(true);
});
