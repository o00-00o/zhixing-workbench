# 知行工作台 · ZhiXing Workbench

[下载最新版 · Latest release](https://github.com/o00-00o/zhixing-workbench/releases/latest) · [English](#english) · [MIT](LICENSE)

在 Obsidian 里，把今天要做的事和相关笔记放在一起。早上看日程，工作时从项目看板打开资料，临时有了想法，随手记下就好。

知行工作台支持电脑和手机，界面为简体中文。日常使用无需注册，也不需要 AI。日历使用北京时间（UTC+8）。

### 开始使用

1. 从同一版本下载 `main.js`、`manifest.json` 和 `styles.css`，放入知识库的 `.obsidian/plugins/zhixing-workbench/` 文件夹。
2. 重启 Obsidian（1.8.7 或更高版本），在「设置 → 第三方插件」中启用 **ZhiXing Workbench**。
3. 在命令面板搜索「打开工作台」。

**隐私**：小知 AI 默认关闭。启用后，提问和授权使用的资料可能发送至你配置的服务，第三方可能留存数据或收费。天气、联网搜索和外部工具按需连接相应服务。

## English

Plan your day alongside your notes in Obsidian. Check your calendar, track tasks on a project board, and capture ideas as they come up.

ZhiXing Workbench runs on desktop and mobile. The interface is in Simplified Chinese, and the calendar uses UTC+8. No account or AI service is required for everyday use.

### Get started

1. Download `main.js`, `manifest.json` and `styles.css` from the same release. Place them in `.obsidian/plugins/zhixing-workbench/` inside your vault.
2. Restart Obsidian (1.8.7 or later) and enable **ZhiXing Workbench** under **Settings → Community plugins**.
3. Search for `打开工作台` (Open workbench) in the command palette.

**Privacy:** The AI assistant is off by default. When enabled, it may send prompts and authorized content to your configured provider. Providers may retain data or charge fees. Optional weather, web search and external tools contact their respective services.

**Build from source:** Run `python3 build.py` with Python 3.9+ to generate the three plugin files in `web/`.
