# Pi Web

[English](../README.md) | [日本語](./README.ja.md) | [Русский](./README.ru.md)

[pi 编程智能体](https://github.com/earendil-works/pi)的本地浏览器界面。Pi Web 与 pi 共用本机配置和会话文件，可在浏览器中查找和继续对话、运行智能体、配置模型与资源，并查看项目文件。

本仓库是 [agegr/pi-web](https://github.com/agegr/pi-web)（MIT）的 fork，跟进上游更新；版本号独立计数，从 1.0.0 开始。

中文微信群：请查看 [GitHub Discussions 帖子](https://github.com/agegr/pi-web/discussions/271)。

![Pi Web 展示包含结构化 Markdown、工具调用和项目导航的 pi 会话](./screenshot2.png)

## 功能

- **会话工作区**：按项目查找、继续、重命名、导出和删除对话，并查看运行状态、上下文占用、花费和压缩信息。
- **两种分支方式**：**新会话**会从较早的消息创建独立会话文件；**从此处编辑**会在当前会话内创建分支。
- **引用其他会话**：在输入框输入 `#`，选一个对话，就能把它的（有长度上限的）记录作为历史上下文带进你的消息。
- **项目文件工具**：浏览和上传文件、查看 Git Diff，并预览源码、Markdown、图片、音频、PDF 和 DOCX；文件变化后会自动刷新。
- **Git worktree**：从侧边栏切换 checkout，同时把同一仓库不同 worktree 的会话归在一起。
- **网页配置**：无需离开 Pi Web，即可管理 Provider 登录和 API Key、模型、模型测试、插件包及技能。
- **英文、简体中文、繁体中文、韩文和俄文界面**：Pi Web 首次打开时跟随浏览器语言，也可在「设置 → 常规 → 语言」中切换语言。

## 快速开始

### 桌面版

| | 下载 | 系统要求 |
| --- | --- | --- |
| **Mac** | [Apple 芯片](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-macos-arm64.zip) · [Intel](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-macos-x64.zip) | macOS 13.5 或更高 |
| **Windows** | [x64](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-windows-x64.zip) · [Arm64](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-windows-arm64.zip) | Windows 10 或 11 |

- **Mac**：打开 zip，把 **Pi Web** 拖进“应用程序”后打开。第一次打开时，到 系统设置 → 隐私与安全性 点一次**仍要打开**。详见 [Mac 版 Pi Web](./macos-app.zh-CN.md)。
- **Windows**：把 zip 解压到一个长期存放的文件夹（不要放在 Program Files），运行 **Pi Web.exe**。如果 SmartScreen 提示“Windows 已保护你的电脑”，点**更多信息**，再点**仍要运行**，只需一次。详见 [Windows 版 Pi Web](./windows-app.zh-CN.md)。

### 通过 npm

Pi Web 要求 Node.js 22.19.0 或更高版本。先用 `node --version` 检查版本，然后运行：

```bash
npx @tasselx/pi-web@latest
```

如果没有自动打开浏览器，请访问 [http://127.0.0.1:30141](http://127.0.0.1:30141)。

如需全局安装 `pi-web` 命令：

```bash
npm install -g @tasselx/pi-web@latest
pi-web
```

命令：

```bash
pi-web version          # 打印已安装的版本
pi-web status           # 列出正在运行的服务
pi-web stop [--port N]  # 停止正在运行的服务
pi-web open [--port N]  # 在浏览器中打开正在运行的服务
pi-web update [--check] # 更新全局 npm 安装
```

更新时先运行 `pi-web stop`，再运行 `pi-web update`（也可以再次执行同一条安装命令）。卸载时运行 `npm uninstall -g @tasselx/pi-web`。

### 从源码构建

如需运行本仓库的检出目录（例如试用尚未发布的改动），请构建并链接命令：

```bash
git clone https://github.com/tasselx/pi-web.git
cd pi-web
npm install
npm run build
npm link
pi-web
```

`npm link` 会把 `pi-web` 命令链接到这个目录并加入 PATH，因此请保留该目录。构建会写入 `.next/`，`npm run dev` 也使用这个目录。如果你同时在这个仓库里开发 Pi Web，请另外克隆一份来构建和运行。

更新源码目录时依次运行 `pi-web stop`、`git pull`、`npm install` 和 `npm run build`，再重新启动 `pi-web`。`pi-web update` 只适用于全局 npm 安装，不适用于源码目录。卸载时运行 `npm unlink -g @tasselx/pi-web` 并删除该目录。

## 配置

`pi-web` 命令的选项。命令行参数优先于对应的环境变量。

| 参数或环境变量 | 用途 | 默认值 |
| --- | --- | --- |
| `--help`、`-h` | 打印启动选项并退出 | — |
| `--port <端口>`、`-p <端口>` 或 `PORT` | 服务端口 | `30141` |
| `--hostname <主机>`、`-H <主机>` 或 `PI_WEB_HOSTNAME` | 监听主机名 | `127.0.0.1` |
| `--no-open` 或 `PI_WEB_NO_OPEN=1` | 不自动打开浏览器 | 自动打开 |
| `PI_WEB_APP_NAME` | 安装后的 PWA 名称 | `Pi Web` |
| `PI_WEB_SKIP_VERSION_CHECK=1` | 关闭 Pi Web 的更新检查 | 未设置 |
| `PI_WEB_ALLOWED_HOSTS` | Pi Web 还接受的主机名，例如反向代理的主机名，用逗号分隔 | 未设置 |
| `PI_WEB_FRAME_ANCESTORS` | 允许用 iframe 嵌入 Pi Web 的来源，用逗号分隔 | 仅限同源 |
| `PI_WEB_WORKTREE_BASE_SUFFIX` | 新建 worktree 所在文件夹名的后缀 | `-worktrees` |
| `PI_WEB_PASSWORD` | 登录密码；API 客户端用 Basic Auth，用户名 `pi` | 不设密码 |
| `PI_WEB_IDLE_TIMEOUT_MS` | 会话空闲多少毫秒后关闭；`0` 表示不关闭 | `600000`（10 分钟） |
| `PI_WEB_SHUTDOWN_DEADLINE_MS` | 留给扩展处理 `session_shutdown` 的毫秒数 | `5000`（5 秒） |
| `PI_CODEMODE_MAX_WORKERS` | 所有会话合计可同时运行的 codemode 脚本数；每个脚本最多用 256 MB | `8` |

例如：

```bash
pi-web -p 8080 --no-open
PI_WEB_APP_NAME='工作 Pi' pi-web
```

### 远程访问

能访问 Pi Web 的人，都能通过智能体在你的电脑上执行命令。桌面版在菜单里选**允许其他设备访问**并设置密码即可。通过 npm 运行时，只有设置了足够长的随机密码、并且在可信网络中，才监听非回环地址：

```bash
PI_WEB_PASSWORD='足够长的随机密码' pi-web --hostname 0.0.0.0
```

密码不会加密连接。要通过互联网访问，请用反向代理提供 HTTPS，或者用 VPN；并把代理的主机名加入 `PI_WEB_ALLOWED_HOSTS`。

明文 HTTP 下浏览器最多只开六个连接，同时开着很多会话、终端或预览时请求会排队；见 [Serving Pi Web over HTTP/2](./http2.md)。

### Docker

本 fork 不发布容器镜像：请在源码目录用 `docker compose up --build` 构建。Compose 示例和需要保留的数据卷见 [Running Pi Web in Docker](./docker.md)。

### HTTP 代理

模型请求会走 `HTTP_PROXY`、`HTTPS_PROXY` 和 `NO_PROXY` 里的代理。

macOS 或 Linux：

```bash
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1 \
npx @tasselx/pi-web@latest
```

Windows PowerShell：

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
npx @tasselx/pi-web@latest
```

## 注意事项

- **智能体数据**：Pi Web 默认读取 `~/.pi/agent` 下的 pi 数据，包括 `sessions/<编码后的工作目录>/<时间戳>_<uuid>.jsonl` 中的会话文件。可通过 `PI_CODING_AGENT_DIR` 指定其他 pi agent 目录。
- **文件系统访问**：Pi Web 必须能读取智能体数据目录及会话记录中的工作目录。与现有 pi 会话共用数据时，请让 Pi Web 运行在与 pi 相同的文件系统环境中。
- **共享配置**：模型面板使用 pi 的模型、设置和凭据存储，因此两种界面都能看到相关更改。已打开的会话要再次选择该模型，才会应用保存后的模型修改。
- **代码模式的 worker**：pi 自己的上限是同时两个沙箱 worker，Pi Web 在没有设置 `PI_CODEMODE_MAX_WORKERS` 时把它提高到 8；这些 worker 由 Pi Web 服务端的所有会话和进程内子代理共用，多出来的脚本最多等待 60 秒，等不到空闲 worker 才会失败。要改这个上限，请在启动 Pi Web 之前把 `PI_CODEMODE_MAX_WORKERS` 设为整数；每个 worker 的脚本最多可占用 256 MB。
- **文件访问边界**：文件浏览器仅能访问在 Pi Web 中选择过的工作目录，以及它已识别的项目或会话根目录；它不是通用的文件系统浏览器。
- **Git worktree**：切换器何时显示、如何创建 worktree，以及删除会产生什么影响，见 [Pi Web 里的 Worktree](./worktrees.zh-CN.md)。
- **扩展的网页卡片**：pi 扩展可以把它的工具调用和命令画成聊天里或侧边标签页里的卡片，在 pi CLI 里仍是原来的 TUI。装上两个示例，再开一个新会话，它会提示你试什么：

  ```bash
  pi install npm:@agegr/pi-ask-user
  pi install npm:@agegr/pi-tic-tac-toe
  ```

  `/ask-user-demo` 让 agent 用卡片问你几道选择题；`/tic-tac-toe` 打开一个和 agent 对弈的棋盘。自己写一个：见 [Integration Hooks](./integrations.md#web-cards-for-extension-tools-and-commands)。
- **pi 插件**：为 pi CLI 写的插件可以直接用。怎么安装、显示在哪里、和终端有什么区别，见 [在 Pi Web 里使用 pi 插件](./extensions.zh-CN.md)。
- **集成接口**：嵌入 Pi Web 的应用可以替换会话行的右键菜单，服务端的 pi 扩展可以让会话不因空闲被关闭；见 [Integration Hooks](./integrations.md)。

## 开发

```bash
npm install
npm run dev
```

开发服务器运行在 [http://127.0.0.1:30141](http://127.0.0.1:30141)。常用检查命令：

```bash
npm test
node_modules/.bin/tsc --noEmit
npm run lint
```

日常开发时不要运行 `next build` 或 `npm run build`。它们会写入 `.next/`，可能干扰开发服务器；仅在发布流程中执行构建。

开始做新功能之前，请先阅读[参与贡献](./CONTRIBUTING.zh-CN.md)，了解哪些改动在范围内以及提交 PR 前的检查项。

贡献者文档：[国际化](./i18n.md)和[发布流程](./release.md)。

## 仓库结构

```text
app/             Next.js 界面和 API 路由
components/      React 界面组件
hooks/           客户端状态和交互 hooks
lib/             会话、智能体、模型、文件、Git 和安全逻辑
public/          静态资源和 PWA 文件
bin/             npm CLI 入口及启动参数解析
packaging/       macOS 和 Windows 桌面版
docs/            面向用户和贡献者的专题文档
demo/            发布到 GitHub Pages 的静态演示站（见 demo/README.md）
```

开发说明和 `docs/agents/` 下的专题笔记见 [AGENTS.md](../AGENTS.md)。

## 许可证

[MIT](../LICENSE)
