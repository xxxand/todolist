# 笺序

笺序是一个用 Vue 3、TypeScript 和 Vite 构建的个人待办清单，支持三层任务、Markdown 和拖动排序。

**[在线使用](https://xxxand.github.io/todolist/)**

## 使用方法

| 操作 | 方法 |
| --- | --- |
| 切换层级 | 「一级任务」显示完整任务树；「二级任务」和「三级任务」按各自的父任务分组。 |
| 新建或编辑 | 点「新建一级任务」添加顶层任务；点任务行右侧的 `+` 添加子任务，点铅笔编辑。编辑器支持 Markdown 实时预览。 |
| 调整顺序 | 按住右侧三条横线，在同一父任务下拖动排序。也可以聚焦拖动按钮，按 `↑` 或 `↓`。子任务会随父任务一起移动。 |
| 完成任务 | 勾选左侧方框，当前任务和所有子任务都会变灰并显示删除线。取消勾选父任务后，子任务恢复各自原有的勾选状态。 |
| 删除任务 | 点右侧垃圾桶，删除当前任务及其所有子任务。 |
| 撤回改动 | 点顶部「撤回」，或按 `Ctrl+Z`（macOS：`⌘Z`），最多连续撤回 10 次。 |

## 保存与备份

任务和撤回记录自动保存在当前浏览器，刷新页面后仍可使用。不同浏览器或设备之间不会自动同步。

- **导出**：下载 `jianxu-tasks.json`，其中包含任务层级、顺序、完成状态和 Markdown 原文。
- **导入**：选择已导出的 JSON 文件。导入会替换当前清单，可以撤回。

## 本地开发

使用 Node.js 24：

```bash
git clone https://github.com/xxxand/todolist.git
cd todolist
npm ci
npm run dev
```

启动后访问终端显示的本地地址。运行 `npm run build` 进行 TypeScript 类型检查并构建到 `dist/`，运行 `npm run preview` 可在本地预览构建结果。

## GitHub Pages 部署

仓库使用 [GitHub Actions](.github/workflows/pages.yml) 构建并发布 `dist/`。推送到 `main` 分支会自动触发部署，也可以在 Actions 页面手动运行工作流。若部署自己的仓库，先在 **Settings → Pages → Build and deployment** 中将 **Source** 设为 **GitHub Actions**。
