// ===== 数据区 =====
// state 是"当前的所有任务"，每个任务是一个对象：
//   text  : 任务文字
//   level : 0=一级任务  1=二级任务  2=三级任务
//   done  : true=已打钩
let state = [];
let inputLevel = 0;  // 空行写字前的"待定级别"：0=一级 1=二级 2=三级
const undoStack = [];  // 撤销栈：放过去的状态
const redoStack = [];  // 重做栈：放被撤销的状态

// ===== 本地保存：把任务存进浏览器 localStorage，关掉再打开还在 =====
const STORAGE_KEY = 'todolist-state';
function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) state = JSON.parse(saved);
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

  let html = '';

  // 1) 画所有任务行（只有一级任务带拖动手柄，在叉子左边）
  for (let i = 0; i < state.length; i++) {
    const t = state[i];
    html +=
      '<div class="row level-' + t.level + (t.done ? ' done' : '') + '" data-index="' + i + '">' +
      '  <input type="checkbox" class="box"' + (t.done ? ' checked' : '') + '>' +
      '  <input type="text" class="text-input" value="' + t.text.replace(/"/g, '&quot;') + '">' +
      (t.level === 0 ? '  <button class="drag" draggable="true" tabindex="-1" title="拖动排序（会带上它的二三级）">⋮⋮</button>' : '') +
      '  <button class="del" tabindex="-1">×</button>' +
      '</div>';
  }

  // 2) 底部固定一行空行，可 Tab 切级别直接看缩进；列表为空时强制一级
  const emptyLevel = state.length === 0 ? 0 : inputLevel;
  for (let k = 0; k < MIN_EMPTY_ROWS; k++) {
    html +=
      '<div class="row empty-row level-' + emptyLevel + '" data-empty="' + k + '">' +
      '  <input type="checkbox" class="box">' +
      '  <input type="text" class="text-input">' +
      '  <button class="del" tabindex="-1">×</button>' +
      '</div>';
  }

  list.innerHTML = html;
  list.scrollTop = scrollTop;  // 恢复滚动位置，别每次都跳回顶部
  // 引导条只在没有任何任务且没被手动叉掉时显示
  document.getElementById('welcome').style.display =
    (state.length === 0 && !welcomeDismissed) ? 'flex' : 'none';
  saveState();  // 每次画完顺手存一份，任务就不丢了
}

// ===== 点击：勾选 / 删除 / 聚焦输入 =====
const list = document.getElementById('list');
list.addEventListener('click', function (e) {
  const row = e.target.closest('.row');
  if (!row) return;
  const textInput = row.querySelector('.text-input');

  if (e.target.classList.contains('box')) {
    if (row.classList.contains('empty-row')) { textInput.focus(); return; }
    pushHistory();
    const i = Number(row.dataset.index);
    state[i].done = !state[i].done;
    render();
  } else if (e.target.classList.contains('del')) {
    if (row.classList.contains('empty-row')) return;  // 空行的叉子只是样子，没东西可删
    deleteTask(Number(row.dataset.index));
  } else if (e.target.classList.contains('drag')) {
    return;  // 拖动手柄：只管拖动，不聚焦输入
  } else {
    textInput.focus();  // 点这一行的任何地方，都开始打字
  }
});

// ===== 一级任务拖动排序：抓起"一级 + 它的二三级"整块移动 =====
let dragBlock = null;  // 正在拖动的块 { start, end }（end 不含）

list.addEventListener('dragstart', function (e) {
  const handle = e.target.closest('.drag');
  if (!handle) return;
  const row = e.target.closest('.row');
  if (!row || row.classList.contains('empty-row')) return;
  const i = Number(row.dataset.index);
  let end = i + 1;
  while (end < state.length && state[end].level > 0) end++;  // 连带它下面的二三级
  dragBlock = { start: i, end: end };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', '');  // 必须设置数据才能拖
  row.classList.add('dragging');
});

list.addEventListener('dragover', function (e) {
  if (!dragBlock) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  // 清理上一次的高亮线
  document.querySelectorAll('.row.drop-before').forEach(function (r) { r.classList.remove('drop-before'); });
  const row = e.target.closest('.row');
  if (!row) return;
  const i = row.classList.contains('empty-row') ? state.length : Number(row.dataset.index);
  if (i >= dragBlock.start && i < dragBlock.end) return;  // 悬停在块自己身上，不显示
  row.classList.add('drop-before');
});

list.addEventListener('drop', function (e) {
  if (!dragBlock) return;
  e.preventDefault();
  const row = e.target.closest('.row');
  // 目标位置：放在悬停行之前；空行/空白处 = 列表末尾
  let target = row && !row.classList.contains('empty-row') ? Number(row.dataset.index) : state.length;
  // 拖回块自己内部：不移动
  if (target >= dragBlock.start && target < dragBlock.end) {
    dragBlock = null;
    return;
  }
  const blockLen = dragBlock.end - dragBlock.start;
  if (target > dragBlock.start) target -= blockLen;  // 块被移除后，目标索引往前挪
  pushHistory();
  const block = state.splice(dragBlock.start, blockLen);
  state.splice(target, 0, ...block);
  dragBlock = null;
  render();
});

list.addEventListener('dragend', function () {
  dragBlock = null;
  document.querySelectorAll('.row.drop-before, .row.dragging').forEach(function (r) {
    r.classList.remove('drop-before', 'dragging');
  });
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
    pushHistory();
    state.push({ text: text, level: state.length === 0 ? 0 : inputLevel, done: false });
    render();
  } else {
    // 在已有任务行里改了字 → 保存；删光了 → 删掉这条任务
    const i = Number(row.dataset.index);
    if (text === '') {
      pushHistory();
      state.splice(i, 1);
      render();
    } else if (text !== state[i].text) {
      pushHistory();
      state[i].text = text;
      render();
    }
  }
});

// ===== 键盘：回车 = 结束这一行；Tab = 切换级别 =====
list.addEventListener('keydown', function (e) {
  const row = e.target.closest('.row');
  if (!row) return;

  if (e.key === 'Enter') {
    e.preventDefault();
    const i = Number(row.dataset.index);
    const isEmptyRow = row.classList.contains('empty-row');
    e.target.blur();  // 先保存当前行（触发上面的 focusout）

    // 然后自动跳到下一行继续写：
    // 下一行是任务行 → 光标落在它上面；没有下一行 → 落到底部空行
    const nextInput = isEmptyRow
      ? document.querySelector('.empty-row .text-input')
      : (document.querySelector('.row[data-index="' + (i + 1) + '"] .text-input') ||
         document.querySelector('.empty-row .text-input'));
    if (nextInput) nextInput.focus();
  } else if (e.key === 'Tab') {
    e.preventDefault();  // 阻止 Tab 跳到浏览器其他控件
    if (row.classList.contains('empty-row')) {
      // 空行：只改这一行的缩进 class，不重建页面，输入的文字和焦点都保留
      // 列表为空时强制一级，Tab 无效
      if (state.length === 0) return;
      inputLevel = (inputLevel + 1) % 3;
      row.className = 'row empty-row level-' + inputLevel;
      return;
    }
    // 任务行：先把正在输入的内容存好，再只改这一行的 class
    const i = Number(row.dataset.index);
    pushHistory();
    state[i].text = e.target.value.trim();      // 保存输入中的文字
    state[i].level = (state[i].level + 1) % 3;  // 一级→二级→三级→一级 循环
    row.className = 'row level-' + state[i].level + (state[i].done ? ' done' : '');

    // 同步拖动手柄：只有一级任务有，切到一级时补上，切走时移除
    const dragBtn = row.querySelector('.drag');
    if (state[i].level === 0 && !dragBtn) {
      const b = document.createElement('button');
      b.className = 'drag';
      b.draggable = true;
      b.tabIndex = -1;
      b.title = '拖动排序（会带上它的二三级）';
      b.textContent = '⋮⋮';
      row.insertBefore(b, row.querySelector('.del'));
    } else if (state[i].level !== 0 && dragBtn) {
      dragBtn.remove();
    }
  }
});

// ===== 全局撤销 / 重做：Ctrl+Z 撤销，Ctrl+Y 重做 =====
document.addEventListener('keydown', function (e) {
  if (e.target.tagName === 'INPUT') return;  // 输入框里按 Ctrl+Z 让浏览器自己处理文字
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
// 浏览器规定：文件选择框必须由用户点击触发，无法自动弹出
function openFilePicker() {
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
          imported = data.filter(function (t) {
            return t && typeof t.text === 'string' &&
                   (t.level === 0 || t.level === 1 || t.level === 2) &&
                   typeof t.done === 'boolean';
          }).map(function (t) {
            return { text: t.text, level: t.level, done: t.done };
          });
        }
      } catch (err) { imported = []; }
      if (imported.length === 0) imported = parseMd(raw);  // 不是 JSON 就按 Markdown 解析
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
        document.getElementById('modalMask').style.display = 'flex';
      }
    };
    reader.readAsText(file);
  };
  fileInput.click();
}

document.getElementById('importBtn').addEventListener('click', openFilePicker);
document.getElementById('welcomeImportBtn').addEventListener('click', openFilePicker);

// ===== 引导条：没数据时显示，可叉掉，关掉后记住 =====
let welcomeDismissed = localStorage.getItem('welcome-dismissed') === '1';
document.getElementById('welcomeCloseBtn').addEventListener('click', function () {
  welcomeDismissed = true;
  localStorage.setItem('welcome-dismissed', '1');
  document.getElementById('welcome').style.display = 'none';
});

// ===== 导入冲突弹窗的三个按钮 =====
document.getElementById('modalOverwrite').addEventListener('click', function () {
  pushHistory();
  state = pendingImport;
  pendingImport = null;
  document.getElementById('modalMask').style.display = 'none';
  render();
});
document.getElementById('modalAppend').addEventListener('click', function () {
  pushHistory();
  state = state.concat(pendingImport);  // 原有任务 + 新导入的
  pendingImport = null;
  document.getElementById('modalMask').style.display = 'none';
  render();
});
document.getElementById('modalCancel').addEventListener('click', function () {
  pendingImport = null;
  document.getElementById('modalMask').style.display = 'none';
});

render();  // 页面一打开就画一次
