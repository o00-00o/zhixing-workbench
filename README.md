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

点击聊天框的盾牌可选择只读、标准或完全权限，选择在本机当前库持续生效，直到你更改。标准模式下写入前会请求确认。完全权限需单独确认，允许直接执行明确的单条日常指令，不代表授权向模型发送资料。

例如，在智能模式下输入「我计划做新媒体，帮我安排近一个月的项目和日程」。检查项目资料、规划、可选笔记以及最多 60 项日程和待办，确认后再创建。父目录留空表示知识库根目录，缺失的普通目录可以一并创建，不覆盖已有文件。新增日程和待办会关联该项目。

新建项目时，时间重叠和已过期的安排只作提醒，重复项默认跳过。结束时间必须晚于开始时间。名称包含「模板」「备份」等词的项目和笔记可以在确认后创建，不会因此扩大 AI 的检索权限。你设置的排除路径仍然有效。

### 小知创建预览 · 2.3.0

在回复末尾打开项目卡片，或在卡片滚出屏幕时点击输入框上方的「查看预览」。可浏览、新建目录或选择已有项目，逐项修改和勾选后再确认。普通对话也可以整理成笔记。开启本机历史后，可以在保留的对话中回看创建记录。

智能规划可按每批最多 7 个可用日整理长排期，最后合并预览。若最新回复提示计划未完成，点击「继续生成」可复用通过校验的批次。分批和重试可能增加模型调用次数及费用。

### 自定义模型连接 · 2.3.1

在「模型连接」中选择「自定义」，按服务商说明选择 OpenAI Chat Completions、OpenAI Responses 或 Anthropic Messages。基址应包含版本路径，例如 `https://example.com/v1`。若服务不提供模型列表，可手动填写模型 ID 后点击「测试连接」。测试会发送一条简短消息，可能计费，不会附带笔记。

优先使用 HTTPS。手动开启局域网 HTTP 会明文传输密钥和内容。遇到跨域限制时，可为可信且不重定向的网关启用「使用 Obsidian 请求」；此模式整条返回，取消不能中止已发出的传输。

## English

**Plan your day in Obsidian and keep the notes you need close at hand.**

ZhiXing Workbench brings your calendar, tasks and projects together on desktop and mobile. Start with a folder you already use. The interface is in Simplified Chinese and the calendar uses UTC+8.

For a Friday design review, choose your design folder as a project, schedule the meeting, and set a task to check the mockups. Capture feedback in a quick note, then use the project board to track what still needs work.

- **Calendar and tasks:** Switch between day, week and month views. Mark tasks as important or urgent, or edit several entries directly in a table.
- **Projects and notes:** Open notes and attachments from existing folders. Organize work by status or create your own board columns.
- **Daily review:** Check the daily brief, overdue tasks and seven-day trends. Optionally connect your own AI provider to discuss selected material.
- **Project setup:** Review and confirm a new project folder, project brief, plan, up to 60 calendar events and tasks, and optional notes. Existing files are never overwritten.
- **Appearance:** Choose a landscape or minimalist theme and arrange navigation to suit your routine.

### Install and open

1. Download `main.js`, `manifest.json` and `styles.css` from the same [GitHub release](https://github.com/o00-00o/zhixing-workbench/releases/latest), not the source archive.
2. Place all three files directly in `.obsidian/plugins/zhixing-workbench/` inside your vault. Restart Obsidian (1.8.7+) and enable **ZhiXing Workbench** under **Settings → Community plugins**.
3. Search for `打开工作台` (Open workbench) in the command palette. Try adding a task or selecting a project folder.

To update manually, back up your vault, disable the plugin, replace only the three files above and re-enable it. Keep your settings and other files in place.

### Data and privacy

Local planning requires no account or AI subscription. The AI assistant is off by default. When enabled, it may send prompts and authorized content to your configured provider, which may retain data or charge fees. Optional weather, web search and external tools contact their respective services. For example, forecasts send the selected city's coordinates to Open-Meteo.

The shield in chat selects read-only, standard or full access for this vault on this device until changed. Standard mode asks before writing. Full access requires separate confirmation and can execute explicit individual commands directly. It does not grant permission to send material to a model. New project proposals still require review and confirmation. Missing ordinary parent folders can be created with the project. Its events and tasks are linked to it.

When creating a project, overlapping or past dates trigger warnings rather than blocking the project. Duplicates are skipped and events must end after they start. Names containing words such as “template” or “backup” no longer block reviewed project creation. Search permissions and excluded paths remain unchanged.

### Assistant previews in 2.3.0

Open the project card at the end of a reply or use the shortcut above the input when the card is out of view. Choose a folder or an existing project and review individual items before confirming. You can also save a conversation as a note. With local history enabled, retained conversations include creation records.

Long schedules can be generated in batches of up to seven available days and reviewed together. If the latest reply offers to resume, you can continue from validated batches. Batching and retries may increase provider calls and costs.

### Custom model connections in 2.3.1

Select OpenAI Chat Completions, OpenAI Responses or Anthropic Messages and include the version path in the base URL. If the provider has no model list, enter a model ID manually and test the connection. The test sends a short message without notes and may incur charges.

Prefer HTTPS. Opting into LAN HTTP exposes keys and content in transit. Use the optional Obsidian transport only for trusted gateways without redirects. It buffers responses and cannot stop transfers already in progress.

### Build from source

Run `python3 build.py` with Python 3.9+ to generate the three plugin files in `web/`. No external Python packages are required.
