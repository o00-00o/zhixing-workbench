# 知行工作台 · ZhiXing Workbench

**在 Obsidian 里安排一天的工作，随时回到相关笔记。**

[下载最新版](https://github.com/o00-00o/zhixing-workbench/releases/latest) · [安装与使用](#安装与使用) · [English](#english) · [反馈问题](https://github.com/o00-00o/zhixing-workbench/issues) · [MIT](LICENSE)

知行把日程、待办和项目放在同一个工作台。你可以继续沿用自己的文件夹和笔记习惯，不必先整理整个知识库。支持桌面和移动端，界面为简体中文，日历使用北京时间（UTC+8）。

![知行工作台：山水主题下的日历与当日日程 / Calendar and agenda on desktop](docs/images/agenda.png)

## 从一场会议开始

假设周五要做一次设计评审。先把「产品设计」文件夹选为项目，在日历里安排评审，给自己留一条「确认设计稿」的待办。开会时用速记记下意见，会后回到项目看板，跟进还没做完的事。下次再打开工作台，最近使用的笔记就在手边。

| 想做什么 | 在知行里怎么做 |
| --- | --- |
| 安排时间 | 在日、周、月视图间切换，查看某天的日程，安排重复事项。 |
| 处理待办 | 按截止时间查看任务，标记重要或紧急；集中整理时，在表格里直接修改。 |
| 跟进项目 | 从现有文件夹打开笔记和附件，按进度或自定义看板整理工作。 |
| 回顾一周 | 在小知主页查看每日简报、逾期待办和七天趋势。需要讨论时，可选用自己的 AI 服务。 |
| 建立项目并安排计划 | 在小知设置中单独允许写入建议。表达明确的项目创建意图后，可一次预览并确认新目录、项目资料、规划、最多 60 项日程与待办及附加笔记；不会覆盖现有文件。 |
| 调整外观 | 在山水和极简主题之间切换，按使用习惯调整入口顺序。 |

<details>
<summary>手机端预览 · Mobile preview</summary>

<img src="docs/images/mobile-agenda.png" alt="手机端日程 / Mobile agenda" width="320"> <img src="docs/images/mobile-tasks.png" alt="深色模式待办 / Tasks in dark mode" width="320">

</details>

## 安装与使用

1. 从 [GitHub Releases](https://github.com/o00-00o/zhixing-workbench/releases/latest) 下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，不要下载源码压缩包。
2. 把三个文件直接放进知识库的 `.obsidian/plugins/zhixing-workbench/` 文件夹。重启 Obsidian（1.8.7 或更高版本），在「设置 → 第三方插件」中启用 **ZhiXing Workbench**。
3. 在命令面板搜索「打开工作台」。第一次使用，可以先加一条待办，再从「项目」选择一个常用文件夹。

手动升级前请先备份知识库并停用插件。只替换上述三个文件，保留原有设置和其他文件，再重新启用。

### 数据与隐私

日程、待办和项目管理可以在本地使用，无需注册或购买 AI 服务。小知 AI 默认关闭。启用后，提问和授权使用的资料可能发送到你配置的服务，服务商可能留存数据或收费。可选的天气、联网搜索和外部工具会连接相应服务，例如天气查询会将所选城市的坐标发送给 Open-Meteo。

AI 写入建议默认关闭；打开后，小知仍只生成可编辑的预览，只有你确认后才会在授权目录中创建文件或写入计划。创建新项目要求选择已有且未排除的父目录，不覆盖现有笔记；规划、日程、待办和项目资料会先展示给你检查。新增日程和待办会关联该项目，之后可在项目看板和小知简报中继续跟进。

## English

**Plan your day in Obsidian and keep the notes you need close at hand.**

ZhiXing Workbench brings your calendar, tasks and projects together on desktop and mobile. Start with a folder you already use. The interface is in Simplified Chinese and the calendar uses UTC+8.

For a Friday design review, choose your design folder as a project, schedule the meeting, and set a task to check the mockups. Capture feedback in a quick note, then use the project board to track what still needs work.

- **Calendar and tasks:** Switch between day, week and month views. Mark tasks as important or urgent, or edit several entries directly in a table.
- **Projects and notes:** Open notes and attachments from existing folders. Organize work by status or create your own board columns.
- **Daily review:** Check the daily brief, overdue tasks and seven-day trends. Optionally connect your own AI provider to discuss selected material.
- **Project setup:** Opt in to AI write proposals. Review and confirm a new project folder, project brief, plan, up to 60 calendar events and tasks, and optional notes; existing files are never overwritten.
- **Appearance:** Choose a landscape or minimalist theme and arrange navigation to suit your routine.

### Install and open

1. Download `main.js`, `manifest.json` and `styles.css` from the same [GitHub release](https://github.com/o00-00o/zhixing-workbench/releases/latest), not the source archive.
2. Place all three files directly in `.obsidian/plugins/zhixing-workbench/` inside your vault. Restart Obsidian (1.8.7+) and enable **ZhiXing Workbench** under **Settings → Community plugins**.
3. Search for `打开工作台` (Open workbench) in the command palette. Try adding a task or selecting a project folder.

To update manually, back up your vault, disable the plugin, replace only the three files above and re-enable it. Keep your settings and other files in place.

### Data and privacy

Local planning requires no account or AI subscription. The AI assistant is off by default. When enabled, it may send prompts and authorized content to your configured provider, which may retain data or charge fees. Optional weather, web search and external tools contact their respective services. For example, forecasts send the selected city's coordinates to Open-Meteo.

AI write proposals are off by default. When enabled, the assistant shows an editable preview and creates files or schedule items only after you confirm. New projects require an existing, authorized parent folder, and existing notes are never overwritten. Created tasks and events are linked to the project for later tracking in the project board and assistant brief.

### Build from source

Run `python3 build.py` with Python 3.9+ to generate the three plugin files in `web/`. No external Python packages are required.
