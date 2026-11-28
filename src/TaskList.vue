<script setup lang="ts">
import { Menu, Pencil, Plus, Trash2 } from '@lucide/vue'
import Draggable from 'vuedraggable'
import { levelNames, renderMarkdown, taskLabel, type Level, type Task, type TaskActions } from './tasks'

const props = defineProps<{
  tasks: Task[]
  level: Level
  parentId: string | null
  inheritedDone?: boolean
  actions: TaskActions
}>()

function moveWithKeyboard(index: number, offset: number) {
  const destination = index + offset
  if (destination < 0 || destination >= props.tasks.length) return
  const siblings = props.tasks.slice()
  const [task] = siblings.splice(index, 1)
  siblings.splice(destination, 0, task)
  props.actions.reorder(siblings, props.parentId)
}
</script>

<template>
  <Draggable
    :model-value="tasks"
    item-key="id"
    handle=".drag-handle"
    ghost-class="drag-placeholder"
    fallback-class="drag-preview"
    :force-fallback="true"
    :fallback-on-body="true"
    :fallback-tolerance="4"
    :disabled="tasks.length < 2"
    :swap-threshold="0.6"
    class="task-list"
    role="list"
    :aria-label="`${levelNames[level]}任务`"
    @update:model-value="actions.reorder($event, parentId)"
  >
    <template #item="{ element: task, index }">
      <div class="task-branch" role="listitem">
        <div
          class="task-row"
          :class="[`task-row--${level}`, { 'is-done': task.done || inheritedDone }]"
        >
          <input
            class="task-check"
            type="checkbox"
            :checked="task.done || inheritedDone"
            :disabled="inheritedDone"
            :title="inheritedDone ? '取消父任务的勾选后可修改' : undefined"
            :aria-label="`完成：${taskLabel(task.text)}`"
            @change="actions.toggle(task.id, parentId)"
          />
          <div class="task-text markdown" v-html="renderMarkdown(task.text)"></div>
          <div class="task-tools">
            <button
              v-if="level < 3"
              type="button"
              class="icon-button"
              title="添加子任务"
              :aria-label="`添加子任务：${taskLabel(task.text)}`"
              @click="actions.add(task.id, level === 1 ? 2 : 3)"
            >
              <Plus />
            </button>
            <button
              type="button"
              class="icon-button"
              title="编辑任务"
              :aria-label="`编辑：${taskLabel(task.text)}`"
              @click="actions.edit(task, parentId, level)"
            >
              <Pencil />
            </button>
            <button
              type="button"
              class="icon-button delete-button"
              title="删除任务"
              :aria-label="`删除：${taskLabel(task.text)}`"
              @click="actions.remove(task.id, parentId)"
            >
              <Trash2 />
            </button>
            <button
              type="button"
              class="icon-button drag-handle"
              title="按住拖动，或用方向键排序"
              :aria-label="`排序：${taskLabel(task.text)}（使用上下方向键）`"
              :disabled="tasks.length < 2"
              @keydown.up.prevent="moveWithKeyboard(index, -1)"
              @keydown.down.prevent="moveWithKeyboard(index, 1)"
            >
              <Menu />
            </button>
          </div>
        </div>
        <TaskList
          v-if="level < 3 && task.children.length"
          class="task-children"
          :tasks="task.children"
          :level="level === 1 ? 2 : 3"
          :parent-id="task.id"
          :inherited-done="task.done || inheritedDone"
          :actions="actions"
        />
      </div>
    </template>
  </Draggable>
</template>
