<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { ArrowDownToLine, ArrowUpFromLine, Check, ChevronRight, ListTodo, Plus, Undo2 } from '@lucide/vue'
import TaskList from './TaskList.vue'
import {
  changeSiblings, historyLimit, levelNames, levels, newTask, parseImport, renderMarkdown,
  starterTasks, storageKey, taskLabel, validTasks, type Level, type Task, type TaskActions,
} from './tasks'

const storageAvailable = ref(true)

function loadBoard(): { tasks: Task[]; history: Task[][] } {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      const data = JSON.parse(saved)
      if (validTasks(data.tasks)) {
        const history = Array.isArray(data.history)
          ? data.history.slice(-historyLimit).filter((entry: unknown) => validTasks(entry))
          : []
        return { tasks: data.tasks, history }
      }
    }
  } catch {
    storageAvailable.value = false
  }
  return { tasks: starterTasks(), history: [] }
}

const initial = loadBoard()
const tasks = shallowRef(initial.tasks)
const history = shallowRef(initial.history)
const activeLevel = ref<Level>(1)
const compactTabs = window.matchMedia('(max-width: 730px)')
const tabOrientation = ref<'horizontal' | 'vertical'>(compactTabs.matches ? 'horizontal' : 'vertical')
const brandIcon = `${import.meta.env.BASE_URL}favicon.svg`
const notice = ref('')
const importError = ref('')
const importInput = ref<HTMLInputElement>()
const dialog = ref<HTMLDialogElement>()
const textarea = ref<HTMLTextAreaElement>()
const draft = ref('')
const editor = ref<{ id?: string; parentId: string | null; level: Level; original?: string }>()
const preview = computed(() => renderMarkdown(draft.value))

const stats = computed(() => {
  const counts = { 1: 0, 2: 0, 3: 0 }
  let completed = 0

  function count(items: Task[], level: Level, inheritedDone = false) {
    for (const task of items) {
      const done = task.done || inheritedDone
      counts[level] += 1
      if (done) completed += 1
      if (level < 3) count(task.children, level === 1 ? 2 : 3, done)
    }
  }

  count(tasks.value, 1)
  return { counts, completed, total: counts[1] + counts[2] + counts[3] }
})

const groups = computed(() => tasks.value.flatMap((root) => {
  if (activeLevel.value === 2) {
    return [{ parent: root, parentDone: root.done, breadcrumb: '' }]
  }
  return root.children.map((parent) => ({
    parent, parentDone: parent.done || root.done, breadcrumb: taskLabel(root.text),
  }))
}))

const views = {
  1: { title: '全部任务', description: '从一级任务往下看，任务和子任务都在这里。' },
  2: { title: '二级任务', description: '按一级任务分组，集中整理每组的子任务。' },
  3: { title: '三级任务', description: '沿着父任务路径，专注最具体的待办事项。' },
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ tasks: tasks.value, history: history.value }))
    storageAvailable.value = true
  } catch {
    storageAvailable.value = false
  }
}

function commit(next: Task[], message = '') {
  history.value = [...history.value, tasks.value].slice(-historyLimit)
  tasks.value = next
  notice.value = message
  persist()
}

function undo() {
  const previous = history.value.at(-1)
  if (!previous) return
  tasks.value = previous
  history.value = history.value.slice(0, -1)
  notice.value = `已撤回。还可撤回 ${history.value.length} 步。`
  persist()
}

function handleUndoShortcut(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey
    || event.key.toLowerCase() !== 'z' || dialog.value?.open) return
  event.preventDefault()
  undo()
}

function syncTabOrientation(event: MediaQueryListEvent) {
  tabOrientation.value = event.matches ? 'horizontal' : 'vertical'
}

onMounted(() => {
  window.addEventListener('keydown', handleUndoShortcut)
  compactTabs.addEventListener('change', syncTabOrientation)
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleUndoShortcut)
  compactTabs.removeEventListener('change', syncTabOrientation)
})

function moveTab(event: KeyboardEvent, level: Level) {
  const next = {
    ArrowUp: levels[(level + 1) % 3],
    ArrowLeft: levels[(level + 1) % 3],
    ArrowDown: levels[level % 3],
    ArrowRight: levels[level % 3],
    Home: 1,
    End: 3,
  }[event.key] as Level | undefined
  if (!next) return
  event.preventDefault()
  activeLevel.value = next
  document.getElementById(`layer-${next}`)?.focus()
}

async function openEditor(parentId: string | null, level: Level, task?: Task) {
  editor.value = { id: task?.id, parentId, level, original: task?.text }
  draft.value = task?.text ?? ''
  await nextTick()
  dialog.value?.showModal()
  textarea.value?.focus()
}

function submitEditor() {
  const text = draft.value
  const target = editor.value
  if (!text.trim() || !target) return

  const { id, parentId, original } = target
  if (text !== original) {
    const next = changeSiblings(tasks.value, parentId, (siblings) => {
      if (!id) return [...siblings, newTask(text)]
      return siblings.map((task) => task.id === id ? { ...task, text } : task)
    })
    commit(next, id ? '已保存修改。' : '已添加任务。')
  }
  dialog.value?.close()
}

const actions: TaskActions = {
  add: (parentId, level) => { void openEditor(parentId, level) },
  edit: (task, parentId, level) => { void openEditor(parentId, level, task) },
  toggle: (id, parentId) => {
    commit(changeSiblings(tasks.value, parentId, (siblings) =>
      siblings.map((task) => task.id === id ? { ...task, done: !task.done } : task)))
  },
  remove: (id, parentId) => {
    commit(changeSiblings(tasks.value, parentId, (siblings) =>
      siblings.filter((task) => task.id !== id)), '已删除任务，可撤回。')
  },
  reorder: (siblings, parentId) => {
    commit(changeSiblings(tasks.value, parentId, () => siblings), '已调整顺序。')
  },
}

async function importBoard(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importError.value = ''

  try {
    const imported = parseImport(await file.text())
    commit(imported, '已导入清单，可撤回。')
    activeLevel.value = 1
  } catch {
    importError.value = '无法导入。请选择笺序导出的 JSON 文件。'
  }
}

function exportBoard() {
  const payload = JSON.stringify({ version: 1, tasks: tasks.value }, null, 2)
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'jianxu-tasks.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  notice.value = '已导出清单。'
}
</script>

<template>
  <div class="workspace">
    <header class="topbar">
      <div class="wordmark">
        <img :src="brandIcon" alt="" width="40" height="40" />
        <span>笺序<small>我的待办清单</small></span>
      </div>
      <div class="toolbar" aria-label="清单操作">
        <button type="button" :disabled="!history.length" :title="`撤回（${history.length}/10）`" @click="undo">
          <Undo2 /><span>撤回</span><span v-if="history.length" class="undo-count">{{ history.length }}</span>
        </button>
        <span class="toolbar-divider" aria-hidden="true"></span>
        <button type="button" @click="importError = ''; importInput?.click()">
          <ArrowUpFromLine /><span>导入</span>
        </button>
        <button type="button" @click="exportBoard">
          <ArrowDownToLine /><span>导出</span>
        </button>
        <input ref="importInput" type="file" accept=".json,application/json" hidden @change="importBoard" />
      </div>
    </header>

    <div class="layout">
      <aside class="sidebar">
        <h2 id="layer-label" class="sidebar-label">清单层级</h2>
        <div class="layer-tabs" role="tablist" aria-labelledby="layer-label" :aria-orientation="tabOrientation">
          <button
            v-for="level in levels"
            :id="`layer-${level}`"
            :key="level"
            type="button"
            role="tab"
            :aria-selected="activeLevel === level"
            :tabindex="activeLevel === level ? 0 : -1"
            aria-controls="task-board"
            @click="activeLevel = level"
            @keydown="moveTab($event, level)"
          >
            <span class="layer-index" aria-hidden="true">{{ level }}</span>
            <span>{{ levelNames[level] }}任务</span>
            <span class="layer-count" :aria-label="`${stats.counts[level]} 项`">{{ stats.counts[level] }}</span>
          </button>
        </div>
        <section class="progress-card" aria-labelledby="progress-label">
          <div class="progress-caption">
            <h2 id="progress-label">完成进度</h2>
            <span><strong>{{ stats.completed }}</strong> / {{ stats.total }}</span>
          </div>
          <progress :value="stats.completed" :max="stats.total || 1" aria-labelledby="progress-label"></progress>
        </section>
        <p class="storage-note" :class="{ 'storage-error': !storageAvailable }">
          <Check v-if="storageAvailable" />{{ storageAvailable ? '任务保存在当前浏览器' : '本地保存失败，请导出备份' }}
        </p>
      </aside>

      <main id="task-board" class="board" role="tabpanel" :aria-labelledby="`layer-${activeLevel}`" tabindex="0">
        <header class="board-heading">
          <div>
            <h1>{{ views[activeLevel].title }}</h1>
            <p>{{ views[activeLevel].description }}</p>
          </div>
          <button v-if="activeLevel === 1" class="primary-button" type="button" @click="actions.add(null, 1)">
            <Plus /> 新建一级任务
          </button>
        </header>

        <p v-if="importError" class="import-error" role="alert">{{ importError }}</p>

        <div v-if="activeLevel === 1 && tasks.length" class="board-body">
          <TaskList :tasks="tasks" :level="1" :parent-id="null" :actions="actions" />
        </div>
        <div v-else-if="activeLevel !== 1 && groups.length" class="board-body board-groups">
          <section v-for="{ parent, parentDone, breadcrumb } in groups" :key="parent.id" class="task-group">
            <header class="group-heading">
              <div class="group-path">
                <span v-if="breadcrumb" class="group-breadcrumb">{{ breadcrumb }}<ChevronRight /></span>
                <h2>{{ taskLabel(parent.text) }}</h2>
              </div>
              <button
                type="button"
                class="add-child"
                :aria-label="`新建${levelNames[activeLevel]}任务：${taskLabel(parent.text)}`"
                @click="actions.add(parent.id, activeLevel)"
              >
                <Plus /> 新建{{ levelNames[activeLevel] }}任务
              </button>
            </header>
            <TaskList
              v-if="parent.children.length"
              :tasks="parent.children"
              :level="activeLevel"
              :parent-id="parent.id"
              :inherited-done="parentDone"
              :actions="actions"
            />
            <p v-else class="group-empty">这个分组还没有{{ levelNames[activeLevel] }}任务。</p>
          </section>
        </div>
        <div v-else class="empty-board">
          <ListTodo />
          <h2>还没有{{ levelNames[activeLevel] }}任务</h2>
          <p>{{ activeLevel === 1 ? '新建一条任务，或导入已有清单。' : '先创建上一级任务，再为它添加子任务。' }}</p>
          <button v-if="activeLevel !== 1" type="button" class="add-child" @click="activeLevel = activeLevel === 2 ? 1 : 2">
            查看{{ activeLevel === 2 ? '一级' : '二级' }}任务
          </button>
        </div>

        <footer class="board-footer">
          <span>按住右侧三条横线，拖动同组任务排序。</span>
          <span aria-live="polite" role="status">{{ notice }}</span>
        </footer>
      </main>
    </div>
  </div>

  <dialog ref="dialog" class="editor" aria-labelledby="editor-title" @close="editor = undefined">
    <form v-if="editor" @submit.prevent="submitEditor">
      <header class="editor-heading">
        <h2 id="editor-title">{{ editor.id ? '编辑' : '新建' }}{{ levelNames[editor.level] }}任务</h2>
        <p id="markdown-hint">支持 Markdown，例如 <code>**粗体**</code>、列表和链接。</p>
      </header>
      <div class="editor-fields">
        <div>
          <label for="task-input">任务内容</label>
          <textarea
            id="task-input"
            ref="textarea"
            v-model="draft"
            placeholder="写下要做的事…"
            aria-describedby="markdown-hint"
            required
            @keydown.ctrl.enter.prevent="submitEditor"
            @keydown.meta.enter.prevent="submitEditor"
          ></textarea>
        </div>
        <div>
          <p class="preview-label">预览</p>
          <div v-if="draft.trim()" class="markdown editor-preview" v-html="preview"></div>
          <div v-else class="editor-preview preview-empty">输入内容后，这里会显示格式。</div>
        </div>
      </div>
      <div class="editor-buttons">
        <button type="button" class="secondary-button" @click="dialog?.close()">取消</button>
        <button type="submit" class="primary-button" :disabled="!draft.trim()">{{ editor.id ? '保存修改' : '添加任务' }}</button>
      </div>
    </form>
  </dialog>
</template>
