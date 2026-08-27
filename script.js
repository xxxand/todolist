// ===== 数据区 =====
// 这份程序采用“一个数据源”的做法：state 是唯一真实数据，页面只是 state 的显示结果。
// 所以不要只改 HTML；需要先改 state，再调用 render() 把新 state 画回页面。
// state 是"当前的所有任务"，每个任务是一个对象：
//   text  : 任务文字
//   level : 0=一级任务  1=二级任务  2=三级任务
//   done  : true=已打钩
let state = [];
let inputLevel = 0;  // 空行写字前的"待定级别"：0=一级 1=二级 2=三级
let inputDone = false;  // 空行写字前的完成状态
const undoStack = [];  // 撤销栈：放过去的状态
const redoStack = [];  // 重做栈：放被撤销的状态

// ===== 本地保存：把任务存进浏览器 localStorage，关掉再打开还在 =====
const STORAGE_KEY = 'todolist-state';

function normalizeTasks(tasks) {
  // 读取本地存储或导入文件时，不能直接相信外部数据。
  // 本函数会丢弃坏数据，并把跳级任务压到合法层级，例如一级任务后不能直接出现三级任务。
  if (!Array.isArray(tasks)) return [];

  const normalized = [];
  tasks.forEach(function (task) {
    if (!task || typeof task.text !== 'string' ||
        !Number.isInteger(task.level) || task.level < 0 || task.level > 2 ||
        typeof task.done !== 'boolean') return;

    // 页面输入框只支持单行；把导入数据中的换行变为空格，保证 Markdown 导出再导入不会丢字。
    const text = task.text.replace(/[\r\n]+/g, ' ');
    if (text.trim() === '') return;

    const previousLevel = normalized.length === 0 ? 0 : normalized[normalized.length - 1].level;
    normalized.push({
      text: text,
      level: normalized.length === 0 ? 0 : Math.min(task.level, previousLevel + 1),
      done: task.done
    });
  });
  return normalized;
}

function escapeAttribute(value) {
  // 任务文字会被拼进 input 的 value 属性。这里把特殊字符转义，防止引号提前结束属性。
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function maxNewTaskLevel(tasks) {
  // 新任务只能比上一条任务多缩进一级，避免出现没有父任务的二级或三级任务。
  return tasks.length === 0 ? 0 : Math.min(tasks[tasks.length - 1].level + 1, 2);
}

// 浏览器直接运行本文件；Node.js 测试会 require 本文件。导出纯函数能让测试不必启动浏览器。
if (typeof module !== 'undefined') module.exports = { normalizeTasks, escapeAttribute };

// Node.js 跑数据测试时没有 document，下面这些与页面有关的代码就不执行。
if (typeof document !== 'undefined') {
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    // 存储不可用时仍保留当前内存中的任务，避免阻断界面操作。
  }
}
function getStorageValue(key) {
  try {
    return localStorage.getItem(key);
  } catch (err) {
    return null;
  }
}
function setStorageValue(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    // 某些浏览器会禁用 localStorage，忽略该持久化失败即可继续使用。
  }
}
function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) state = normalizeTasks(JSON.parse(saved));
  } catch (err) {
    state = [];  // 存的数据坏了就当空的
  }
}
loadState();

// ===== 撤销 / 重做：每次操作前把当前 state 完整存一份进撤销栈 =====
function pushHistory() {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 100) undoStack.shift();  // 最多留 100 步，防止占太多内存
  redoStack.length = 0;  // 有新操作后，"重做"历史就作废了
}
function undo() {
  if (undoStack.length === 0) return;  // 没得撤了
  redoStack.push(JSON.stringify(state));  // 当前状态先放到重做栈
  state = JSON.parse(undoStack.pop());   // 取回过去的状态
  render();
}
function redo() {
  if (redoStack.length === 0) return;
  undoStack.push(JSON.stringify(state));
  state = JSON.parse(redoStack.pop());
  render();
}

// ===== 删除任务（带"连坐"） =====
// 删除第 index 条，它下面所有比它低级的任务一起删。
// 原理：一级任务后面连续的二级、三级任务都属于它；
//       二级任务后面连续的三级任务都属于这个二级任务。
function deleteTask(index) {
  pushHistory();
  let end = index + 1;
  while (end < state.length && state[end].level > state[index].level) end++;
  state.splice(index, end - index);  // 从 index 开始删掉一段
  render();
}

// ===== 渲染：把 state 画到页面上 =====
// 横线由 CSS 背景画（style.css 里 #list 的 repeating-linear-gradient），
// 所以空行只需固定一行，内容不足时也不会有滚动条。
const MIN_EMPTY_ROWS = 1;  // 底部固定一行空行

function render() {
  const list = document.getElementById('list');
  const scrollTop = list.scrollTop;  // 先记住滚动位置
  keyboardDragStart = null;

  // 先用字符串拼好整个列表，再一次性交给 innerHTML。小型应用这样写最直观。
  let html = '';

  // 1) 画所有任务行（拖动手柄会连带其下级任务）
  for (let i = 0; i < state.length; i++) {
    const t = state[i];
    html +=
      '<div class="row level-' + t.level + (t.done ? ' done' : '') + '" role="listitem" aria-level="' + (t.level + 1) + '" data-index="' + i + '">' +
       '  <input type="checkbox" class="box" aria-label="标记任务完成：' + escapeAttribute(t.text) + '"' + (t.done ? ' checked' : '') + '>' +
       '  <input type="text" class="text-input" aria-label="任务：' + escapeAttribute(t.text) + '" value="' + escapeAttribute(t.text) + '">' +
       '  <button class="drag" draggable="true" title="拖动排序（会带上它的下级任务）；按空格抓取，再按上下箭头移动" aria-label="拖动排序：' + escapeAttribute(t.text) + '" aria-keyshortcuts="Space ArrowUp ArrowDown Escape" aria-pressed="false">⋮⋮</button>' +
       '  <button class="del" aria-label="删除任务：' + escapeAttribute(t.text) + '">×</button>' +
      '</div>';
  }

  // 2) 底部固定一行空行，可 Tab 切级别直接看缩进；列表为空时强制一级
  const emptyLevel = state.length === 0 ? 0 : Math.min(inputLevel, maxNewTaskLevel(state));
  inputLevel = emptyLevel;
  for (let k = 0; k < MIN_EMPTY_ROWS; k++) {
    html +=
      '<div class="row empty-row level-' + emptyLevel + '" role="listitem" aria-level="' + (emptyLevel + 1) + '" data-empty="' + k + '">' +
       '  <input type="checkbox" class="box" aria-label="标记新任务完成"' + (inputDone ? ' checked' : '') + '>' +
       '  <input type="text" class="text-input" aria-label="新任务">' +
      '</div>';
  }

  // 这一步会替换旧任务行，所以需要在替换前记住滚动位置；焦点则由各个键盘操作按需恢复。
  list.innerHTML = html;
  list.scrollTop = scrollTop;  // 恢复滚动位置，别每次都跳回顶部
  // 引导条只在没有任何任务且没被手动叉掉时显示
  document.getElementById('welcome').style.display =
    (state.length === 0 && !welcomeDismissed) ? 'flex' : 'none';
  saveState();  // 每次画完顺手存一份，任务就不丢了
}

// ===== 点击：勾选 / 删除 / 聚焦输入 =====
const list = document.getElementById('list');
function commitEmptyTask(row) {
  // 空行没有对应的 state 项。用户输入文字后离开空行，才在这里真正创建任务对象。
  if (!row.isConnected) return;
  const text = row.querySelector('.text-input').value.trim();
  if (text === '') return;
  pushHistory();
  state.push({ text: text, level: Math.min(inputLevel, maxNewTaskLevel(state)), done: inputDone });
  inputDone = false;
  render();
}

list.addEventListener('mousedown', function (e) {
  const row = e.target.closest('.row');
  const activeInput = document.activeElement;
  // 勾选空行，或操作已清空任务的行内控件时，保留文本框焦点。
  // 否则浏览器会先触发 focusout 删除该行，再让点击落到错误的下一行。
  if ((e.target.classList.contains('box') && row && row.classList.contains('empty-row')) ||
       ((e.target.classList.contains('box') || e.target.classList.contains('del')) && row &&
        !row.classList.contains('empty-row') && activeInput && activeInput.classList.contains('text-input') &&
       activeInput.closest('.row') === row && activeInput.value.trim() === '')) {
    e.preventDefault();
  }
});
list.addEventListener('click', function (e) {
  const row = e.target.closest('.row');
  if (!row) return;
  const textInput = row.querySelector('.text-input');

  if (e.target.classList.contains('box')) {
    if (row.classList.contains('empty-row')) {
      inputDone = e.target.checked;
      textInput.focus();
      return;
    }
    if (document.activeElement === textInput && textInput.value.trim() === '') {
      deleteTask(Number(row.dataset.index));
      return;
    }
    pushHistory();
    const i = Number(row.dataset.index);
    state[i].done = !state[i].done;
    render();
    if (e.detail === 0) {
      const updatedBox = document.querySelector('.row[data-index="' + i + '"] .box');
      if (updatedBox) updatedBox.focus();
    }
  } else if (e.target.classList.contains('del')) {
    if (row.classList.contains('empty-row')) return;  // 空行的叉子只是样子，没东西可删
    deleteTask(Number(row.dataset.index));
  } else if (e.target.classList.contains('drag')) {
    return;  // 拖动手柄：只管拖动，不聚焦输入
  } else {
    textInput.focus();  // 点这一行的任何地方，都开始打字
  }
});

// ===== 同级任务拖动排序：抓起任务 + 它的下级任务整块移动 =====
let dragBlock = null;  // 正在拖动的块 { start, end }（end 不含）
let keyboardDragStart = null;

function getTaskBlockEnd(index) {
  // 平铺数组中，“当前任务后面连续的更深级任务”都属于当前任务。
  // 返回值是这个任务块结束后的索引，便于整块移动或删除。
  let end = index + 1;
  while (end < state.length && state[end].level > state[index].level) end++;
  return end;
}

function getSiblingBounds(index) {
  // 找出当前任务能排序的范围：
  // 一级任务可以在整个数组内排序；二级任务只能在所属一级任务内；三级同理。
  const level = state[index].level;
  if (level === 0) return { start: 0, end: state.length, level: level };

  let parent = index - 1;
  while (parent >= 0 && state[parent].level >= level) parent--;
  if (parent < 0 || state[parent].level !== level - 1) return null;

  let end = parent + 1;
  while (end < state.length && state[end].level > level - 1) end++;
  return { start: parent + 1, end: end, level: level };
}

function sameSiblingScope(a, b) {
  // 两个任务的排序范围完全一致，才允许互相作为拖放目标。
  return a && b && a.start === b.start && a.end === b.end && a.level === b.level;
}

function moveTaskBlock(start, end, target) {
  // Array.splice 先移除一段，再插入到新位置。目标在原块之后时，
  // 移除动作会让索引前移，所以需要减去块长度。
  const blockLen = end - start;
  if (target >= start && target < end) return start;
  if (target > start) target -= blockLen;
  pushHistory();
  const block = state.splice(start, blockLen);
  state.splice(target, 0, ...block);
  render();
  return target;
}

list.addEventListener('dragstart', function (e) {
  const handle = e.target.closest('.drag');
  if (!handle) return;
  const row = e.target.closest('.row');
  if (!row || row.classList.contains('empty-row')) return;
  const i = Number(row.dataset.index);
  const scope = getSiblingBounds(i);
  if (!scope) return;
  dragBlock = { start: i, end: getTaskBlockEnd(i), scope: scope };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', '');  // 必须设置数据才能拖
  row.classList.add('dragging');
});

list.addEventListener('dragover', function (e) {
  if (!dragBlock) return;
  // 清理上一次的高亮线
  document.querySelectorAll('.row.drop-before, .row.drop-after').forEach(function (r) {
    r.classList.remove('drop-before', 'drop-after');
  });
  const row = e.target.closest('.row');
  if (!row) return;
  if (row.classList.contains('empty-row')) {
    // 只有一级任务能拖到整个列表最末尾；二级、三级不能借此跨出父任务。
    if (dragBlock.scope.level !== 0 || dragBlock.scope.end !== state.length) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    row.classList.add('drop-before');
    return;
  }
  const targetIndex = Number(row.dataset.index);
  if (state[targetIndex].level !== dragBlock.scope.level ||
      !sameSiblingScope(dragBlock.scope, getSiblingBounds(targetIndex))) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  if (targetIndex >= dragBlock.start && targetIndex < dragBlock.end) return;
  // 指针在目标行的上半部放前面，下半部放后面。
  row.classList.add(e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2 ? 'drop-after' : 'drop-before');
});

list.addEventListener('drop', function (e) {
  if (!dragBlock) return;
  e.preventDefault();
  const row = e.target.closest('.row');
  let target;
  if (row && row.classList.contains('empty-row')) {
    if (dragBlock.scope.level !== 0 || dragBlock.scope.end !== state.length) {
      dragBlock = null;
      return;
    }
    target = state.length;
  } else if (row) {
    const targetIndex = Number(row.dataset.index);
    if (state[targetIndex].level !== dragBlock.scope.level ||
        !sameSiblingScope(dragBlock.scope, getSiblingBounds(targetIndex))) {
      dragBlock = null;
      return;
    }
    target = targetIndex + (row.classList.contains('drop-after') ? getTaskBlockEnd(targetIndex) - targetIndex : 0);
  } else {
    dragBlock = null;
    return;
  }
  // 拖回块自己内部：不移动
  if (target >= dragBlock.start && target < dragBlock.end) {
    dragBlock = null;
    return;
  }
  moveTaskBlock(dragBlock.start, dragBlock.end, target);
  dragBlock = null;
});

list.addEventListener('dragend', function () {
  dragBlock = null;
  document.querySelectorAll('.row.drop-before, .row.drop-after, .row.dragging').forEach(function (r) {
    r.classList.remove('drop-before', 'drop-after', 'dragging');
  });
});

list.addEventListener('keydown', function (e) {
  const handle = e.target.closest('.drag');
  if (!handle) return;
  const row = handle.closest('.row');
  const start = Number(row.dataset.index);

  if (e.key === ' ' || e.key === 'Enter') {
    // 第一次按下代表“抓取”，再次按下代表“放下”。真正移动由方向键完成。
    e.preventDefault();
    if (keyboardDragStart !== null && keyboardDragStart !== start) {
      const previousHandle = document.querySelector('.row[data-index="' + keyboardDragStart + '"] .drag');
      if (previousHandle) previousHandle.setAttribute('aria-pressed', 'false');
    }
    keyboardDragStart = keyboardDragStart === start ? null : start;
    handle.setAttribute('aria-pressed', String(keyboardDragStart !== null));
    return;
  }
  if (e.key === 'Escape' && keyboardDragStart !== null) {
    e.preventDefault();
    keyboardDragStart = null;
    handle.setAttribute('aria-pressed', 'false');
    return;
  }
  if (keyboardDragStart === null || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;

  e.preventDefault();
  const scope = getSiblingBounds(keyboardDragStart);
  if (!scope) return;
  // 只收集相同层级且相同父任务下的兄弟任务，方向键不能越过这个范围。
  const siblings = [];
  for (let i = scope.start; i < scope.end; i++) {
    if (state[i].level === scope.level) siblings.push(i);
  }
  const siblingPosition = siblings.indexOf(keyboardDragStart);
  if ((e.key === 'ArrowUp' && siblingPosition === 0) ||
      (e.key === 'ArrowDown' && siblingPosition === siblings.length - 1)) return;

  const target = e.key === 'ArrowUp'
    ? siblings[siblingPosition - 1]
    : (siblingPosition === siblings.length - 2 ? scope.end : siblings[siblingPosition + 1]);
  keyboardDragStart = moveTaskBlock(keyboardDragStart, getTaskBlockEnd(keyboardDragStart), target);
  const updatedHandle = document.querySelector('.row[data-index="' + keyboardDragStart + '"] .drag');
  if (updatedHandle) {
    updatedHandle.setAttribute('aria-pressed', 'true');
    updatedHandle.focus();
  }
});

// ===== 输入框失焦 = 保存 =====
list.addEventListener('focusout', function (e) {
  if (!e.target.classList || !e.target.classList.contains('text-input')) return;
  const row = e.target.closest('.row');
  const text = e.target.value.trim();  // trim 去掉首尾空格

  if (row.classList.contains('empty-row')) {
    // 在预留空行里写了字 → 变成一条新任务
    // 列表为空时强制第一条是一级（避免以二级/三级开头）
    if (text === '') return;
    // Shift+Tab 从文字框回到“完成”勾选框时，先不要创建任务，让用户有机会勾选完成。
    if (e.relatedTarget && e.relatedTarget.classList.contains('box') &&
        e.relatedTarget.closest('.row') === row) return;
    commitEmptyTask(row);
  } else {
    // 在已有任务行里改了字 → 保存；删光了 → 删掉这条任务
    const i = Number(row.dataset.index);
    if (text === '') {
      deleteTask(i);
    } else if (text !== state[i].text) {
      pushHistory();
      state[i].text = text;
      render();
    }
  }
});

list.addEventListener('focusout', function (e) {
  if (!e.target.classList || !e.target.classList.contains('box')) return;
  const row = e.target.closest('.empty-row');
  // 从空行勾选框回到同一行文字框时仍在编辑，不提交；离开整行才提交。
  if (!row || (e.relatedTarget && e.relatedTarget.classList.contains('text-input') &&
               e.relatedTarget.closest('.row') === row)) return;
  commitEmptyTask(row);
});

// ===== 键盘：回车 = 结束这一行；Tab = 切换级别 =====
list.addEventListener('keydown', function (e) {
  const row = e.target.closest('.row');
  if (!row || !e.target.classList.contains('text-input')) return;

  if (e.key === 'Enter') {
    e.preventDefault();
    const i = Number(row.dataset.index);
    const isEmptyRow = row.classList.contains('empty-row');
    const removesCurrentRow = !isEmptyRow && e.target.value.trim() === '';
    e.target.blur();  // 先保存当前行（触发上面的 focusout）

    // 然后自动跳到下一行继续写：
    // 下一行是任务行 → 光标落在它上面；没有下一行 → 落到底部空行
    const nextInput = isEmptyRow
      ? document.querySelector('.empty-row .text-input')
      : (document.querySelector('.row[data-index="' + (removesCurrentRow ? i : i + 1) + '"] .text-input') ||
         document.querySelector('.empty-row .text-input'));
    if (nextInput) nextInput.focus();
  } else if (e.key === 'Tab') {
    // Shift+Tab 保留浏览器原生的“回到上一个控件”，这样键盘用户能访问空行勾选框。
    if (e.shiftKey) return;
    e.preventDefault();  // 阻止 Tab 跳到浏览器其他控件
    if (row.classList.contains('empty-row')) {
      // 空行：只改这一行的缩进 class，不重建页面，输入的文字和焦点都保留
      // 列表为空时强制一级，Tab 无效
      if (state.length === 0) return;
      const maxLevel = maxNewTaskLevel(state);
      inputLevel = inputLevel > maxLevel ? 0 : (inputLevel + 1) % (maxLevel + 1);
      row.className = 'row empty-row level-' + inputLevel;
      return;
    }
    // 任务行：先把正在输入的内容存好，再只改这一行的 class
    const i = Number(row.dataset.index);
    if (e.target.value.trim() === '') {
      e.target.blur();
      return;
    }
    // 当前实现把父子关系编码在连续的 level 值中。含有下级任务时单独改父任务的 level
    // 会让子任务改挂到别处，因此要求先处理下级任务，或使用拖拽移动整个任务块。
    if (getTaskBlockEnd(i) > i + 1) return;
    const nextLevel = (state[i].level + 1) % 3;
    const previousLevel = i === 0 ? -1 : state[i - 1].level;
    const followingLevel = i === state.length - 1 ? -1 : state[i + 1].level;
    // 首条必须为一级；变更后不能让下一条跳过一个层级。
    if (nextLevel > previousLevel + 1 || (followingLevel !== -1 && followingLevel > nextLevel + 1)) return;
    pushHistory();
    state[i].text = e.target.value.trim();      // 保存输入中的文字
    state[i].level = nextLevel;                 // 一级→二级→三级→一级 循环
    render();
    const updatedInput = document.querySelector('.row[data-index="' + i + '"] .text-input');
    if (updatedInput) updatedInput.focus();
  }
});

// ===== 全局撤销 / 重做：Ctrl+Z 撤销，Ctrl+Y 重做 =====
document.addEventListener('keydown', function (e) {
  if (e.target.classList && e.target.classList.contains('text-input')) return;  // 文本框里保留浏览器原生撤销
  if (e.ctrlKey && e.key === 'z') { e.preventDefault(); undo(); }
  if (e.ctrlKey && e.key === 'y') { e.preventDefault(); redo(); }
});

// ===== 撤销 / 重做按钮（效果等同 Ctrl+Z / Ctrl+Y） =====
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

// ===== 导入 / 导出（Markdown 格式） =====
// 导出格式：
//   - 一级任务
//     - [x] 二级任务（已完成）  ← 完成的加 [x]，没完成的照旧
function stateToMd() {
  return state.map(function (t) {
    return '  '.repeat(t.level) + '- ' + (t.done ? '[x] ' : '') + t.text;
  }).join('\n');
}

// 解析 Markdown：行首缩进决定级别（2 空格 = 一级的下一级），兼容 "[x] 已完成" 写法
function parseMd(text) {
  // Markdown 不是严格的数据库格式，因此只读取形如 "- 任务" 的行；其他文字直接跳过。
  const tasks = [];
  text.split('\n').forEach(function (line) {
    const m = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (!m) return;
    const indent = m[1].length;
    let level = indent < 2 ? 0 : (indent < 4 ? 1 : 2);
    let content = m[2];
    let done = false;
    const dm = content.match(/^\[(.)\]\s+(.*)$/);
    if (dm) {
      done = dm[1] === 'x' || dm[1] === 'X';
      content = dm[2];
    }
    if (content.trim() !== '') {
      tasks.push({ text: content.trim(), level: level, done: done });
    }
  });
  return tasks;
}

// 导出：生成一个 .md 文件下载下来
document.getElementById('exportBtn').addEventListener('click', function () {
  const blob = new Blob([stateToMd()], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'task.md';
  a.click();
  URL.revokeObjectURL(url);
});

// ===== 导入：打开文件选择框并处理（导入按钮和启动引导条共用） =====
let pendingImport = null;  // 暂时存着"等用户决定怎么处理"的导入数据
let importTrigger = null;
function closeImportModal() {
  // 弹窗关闭后，把焦点还给原来的导入按钮，键盘用户不会迷失位置。
  pendingImport = null;
  document.getElementById('modalMask').style.display = 'none';
  if (importTrigger) importTrigger.focus();
  importTrigger = null;
}
// 浏览器规定：文件选择框必须由用户点击触发，无法自动弹出
function openFilePicker() {
  // 浏览器安全规则要求文件选择框必须由真实点击触发，不能在页面加载时自动弹出。
  const trigger = document.activeElement;
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.md,.txt,.json';
  fileInput.onchange = function () {
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const raw = reader.result;
      let imported = [];
      try {
        // 先试试是不是旧的 JSON 格式
        const data = JSON.parse(raw);
        if (Array.isArray(data)) {
          imported = normalizeTasks(data);
        }
      } catch (err) { imported = []; }
      if (imported.length === 0) imported = normalizeTasks(parseMd(raw));  // 不是 JSON 就按 Markdown 解析
      if (imported.length === 0) {
        alert('这个文件里没有可用的任务数据');
        return;
      }
      if (state.length === 0) {
        // 列表本来是空的：直接导入，不用问
        pushHistory();
        state = imported;
        render();
      } else {
        // 已有内容：弹窗让用户选 覆盖 / 追加 / 取消
        pendingImport = imported;
        importTrigger = trigger;
        document.getElementById('modalMask').style.display = 'flex';
        document.getElementById('modalOverwrite').focus();
      }
    };
    reader.onerror = function () {
      alert('文件读取失败，请重试');
    };
    reader.readAsText(file);
  };
  fileInput.click();
}

document.getElementById('importBtn').addEventListener('click', openFilePicker);
document.getElementById('welcomeImportBtn').addEventListener('click', openFilePicker);

// ===== 引导条：没数据时显示，可叉掉，关掉后记住 =====
let welcomeDismissed = getStorageValue('welcome-dismissed') === '1';
document.getElementById('welcomeCloseBtn').addEventListener('click', function () {
  welcomeDismissed = true;
  setStorageValue('welcome-dismissed', '1');
  document.getElementById('welcome').style.display = 'none';
});

// ===== 导入冲突弹窗的三个按钮 =====
document.getElementById('modalOverwrite').addEventListener('click', function () {
  pushHistory();
  state = pendingImport;
  closeImportModal();
  render();
});
document.getElementById('modalAppend').addEventListener('click', function () {
  pushHistory();
  state = normalizeTasks(state.concat(pendingImport));  // 原有任务 + 新导入的
  closeImportModal();
  render();
});
document.getElementById('modalCancel').addEventListener('click', function () {
  closeImportModal();
});

document.getElementById('modalMask').addEventListener('keydown', function (e) {
  // 弹窗打开时把 Tab 限制在三个按钮之间，Escape 则视为取消。
  const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
  if (e.key === 'Escape') {
    e.preventDefault();
    closeImportModal();
  } else if (e.key === 'Tab') {
    const current = buttons.indexOf(document.activeElement);
    const next = (current + (e.shiftKey ? buttons.length - 1 : 1)) % buttons.length;
    e.preventDefault();
    buttons[next].focus();
  }
});

render();  // 页面一打开就画一次
}
