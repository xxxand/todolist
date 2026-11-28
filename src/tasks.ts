import MarkdownIt from 'markdown-it'

export interface Task {
  id: string
  text: string
  done: boolean
  children: Task[]
}

export type Level = 1 | 2 | 3
export const levels = [1, 2, 3] as const
export const levelNames = { 1: '一级', 2: '二级', 3: '三级' } as const

export interface TaskActions {
  add(parentId: string | null, level: Level): void
  edit(task: Task, parentId: string | null, level: Level): void
  toggle(id: string, parentId: string | null): void
  remove(id: string, parentId: string | null): void
  reorder(siblings: Task[], parentId: string | null): void
}

const markdown = new MarkdownIt({ breaks: true, html: false })

export function renderMarkdown(text: string): string {
  return markdown.render(text)
}

export function taskLabel(text: string): string {
  return text.split(/\r?\n/, 1)[0].replace(/^[#>\s]+|[*_`~]/g, '').trim().slice(0, 80) || '任务'
}

export function newTask(text: string, children: Task[] = [], done = false): Task {
  return { id: crypto.randomUUID(), text, done, children }
}

export function starterTasks(): Task[] {
  return [
    newTask('安排这一周', [
      newTask('整理本周要做的事', [
        newTask('列出 **三件** 优先事项'),
        newTask('在日历上留出时间'),
      ]),
      newTask('把零散的笔记归到一处', [], true),
    ]),
    newTask('留一点阅读时间', [
      newTask('读一章，记下喜欢的句子'),
    ]),
    newTask('周五回顾这一周'),
  ]
}

export function changeSiblings(
  tasks: Task[],
  parentId: string | null,
  change: (siblings: Task[]) => Task[],
): Task[] {
  if (parentId === null) return change(tasks)

  return tasks.map((task) => task.id === parentId
    ? { ...task, children: change(task.children) }
    : { ...task, children: changeSiblings(task.children, parentId, change) })
}

export const storageKey = 'jianxu:v1'
export const historyLimit = 10

export function validTasks(input: unknown, depth = 1, ids = new Set<string>()): input is Task[] {
  if (!Array.isArray(input)) return false
  if (depth > 3) return input.length === 0

  return input.every((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return false
    const { id, text, done, children } = entry as Partial<Task>
    if (typeof id !== 'string' || !id || ids.has(id)
      || typeof text !== 'string' || !text.trim() || typeof done !== 'boolean') return false
    ids.add(id)
    return validTasks(children, depth + 1, ids)
  })
}

export function parseImport(source: string): Task[] {
  const data = JSON.parse(source.replace(/^\uFEFF/, ''))
  if (data?.version !== 1 || !validTasks(data.tasks)) {
    throw new Error('Invalid task file')
  }
  return data.tasks
}
