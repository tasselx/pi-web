# Pi Web

[English](../README.md) | [简体中文](./README.zh-CN.md) | [Русский](./README.ru.md)

[pi コーディングエージェント](https://github.com/earendil-works/pi) のローカルブラウザー UI です。Pi Web は pi と同じローカル設定とセッションファイルを使用し、ブラウザーから会話の検索と再開、エージェントの実行、モデルやリソースの設定、プロジェクトファイルの確認を行えます。

このリポジトリは [agegr/pi-web](https://github.com/agegr/pi-web)（MIT）のフォークです。アップストリームに追従しますが、バージョン番号は独自で、1.0.0 から始まります。

![構造化された Markdown、ツール呼び出し、プロジェクトナビゲーションとともに pi セッションを表示する Pi Web](./screenshot2.png)

## 機能

- **セッションワークスペース**：プロジェクトごとに会話を閲覧、再開、名前変更、エクスポート、削除し、実行状態、コンテキスト使用量、コスト、コンパクション情報を確認できます。
- **2 種類の分岐**：**New session** は以前のメッセージから独立したセッションファイルを作成し、**Edit from here** は現在のセッション内にブランチを作成します。
- **ほかのセッションの参照**：入力欄で `#` を入力して会話を選ぶと、その記録（長さに上限あり）を過去のコンテキストとしてメッセージに含められます。
- **プロジェクトファイルツール**：ファイルの閲覧とアップロード、Git Diff の確認、ソース、Markdown、画像、音声、PDF、DOCX のプレビューに対応し、変更時は自動更新されます。
- **Git worktree**：同じリポジトリのセッションをまとめたまま、サイドバーからチェックアウトを切り替えられます。
- **Web での設定**：Pi Web を離れずに、Provider のログインと API Key、モデル、モデルテスト、プラグインパッケージ、スキルを管理できます。
- **英語、簡体字中国語、繁体字中国語、韓国語、ロシア語の UI**：初回はブラウザーの言語に従い、設定 → 一般 → 言語から切り替えられます。

## クイックスタート

### デスクトップアプリ

| | ダウンロード | 動作環境 |
| --- | --- | --- |
| **Mac** | [Apple シリコン](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-macos-arm64.zip) · [Intel](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-macos-x64.zip) | macOS 13.5 以降 |
| **Windows** | [x64](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-windows-x64.zip) · [Arm64](https://github.com/tasselx/pi-web/releases/latest/download/Pi-Web-windows-arm64.zip) | Windows 10 または 11 |

- **Mac**：zip を開き、**Pi Web** を「アプリケーション」にドラッグして開きます。初回は「システム設定」→「プライバシーとセキュリティ」で**このまま開く**を一度クリックします。詳しくは [Pi Web for Mac](./macos-app.md) を参照してください。
- **Windows**：zip を残しておくフォルダー（Program Files 以外）に展開し、**Pi Web.exe** を実行します。SmartScreen に「Windows によって PC が保護されました」と表示されたら、**詳細情報**、**実行**の順に一度クリックします。詳しくは [Pi Web for Windows](./windows-app.md) を参照してください。

### npm から

Pi Web には Node.js 22.19.0 以降が必要です。`node --version` でバージョンを確認してから、次を実行します：

```bash
npx @tasselx/pi-web@latest
```

ブラウザーが開かない場合は [http://127.0.0.1:30141](http://127.0.0.1:30141) にアクセスしてください。

`pi-web` コマンドをグローバルにインストールする場合：

```bash
npm install -g @tasselx/pi-web@latest
pi-web
```

コマンド：

```bash
pi-web version          # インストール済みのバージョンを表示
pi-web status           # 実行中のサーバーを一覧表示
pi-web stop [--port N]  # 実行中のサーバーを停止
pi-web open [--port N]  # 実行中のサーバーをブラウザーで開く
pi-web update [--check] # グローバル npm インストールを更新
```

更新時は `pi-web stop` を実行してから `pi-web update` を実行します（同じインストールコマンドの再実行でも構いません）。アンインストールするには `npm uninstall -g @tasselx/pi-web` を実行します。

### ソースからビルドする

このリポジトリのチェックアウトを実行する場合（たとえば未リリースの変更を試すとき）は、ビルドしてコマンドをリンクします：

```bash
git clone https://github.com/tasselx/pi-web.git
cd pi-web
npm install
npm run build
npm link
pi-web
```

`npm link` は `pi-web` コマンドをこのディレクトリにリンクして PATH に追加するため、ディレクトリはそのまま残してください。ビルドは `.next/` に書き込まれ、`npm run dev` も同じディレクトリを使います。このリポジトリで Pi Web の開発も行う場合は、ビルドして実行する用に別のクローンを用意してください。

ソースのチェックアウトを更新するには `pi-web stop`、`git pull`、`npm install`、`npm run build` を順に実行してから、`pi-web` を再び起動します。`pi-web update` はグローバル npm インストール用で、ソースのチェックアウトには使えません。アンインストールするには `npm unlink -g @tasselx/pi-web` を実行し、ディレクトリを削除します。

## 設定

`pi-web` コマンドのオプションです。コマンドラインオプションは対応する環境変数より優先されます。

| オプションまたは環境変数 | 用途 | デフォルト |
| --- | --- | --- |
| `--help`、`-h` | 起動オプションを表示して終了 | — |
| `--port <port>`、`-p <port>`、または `PORT` | サーバーポート | `30141` |
| `--hostname <host>`、`-H <host>`、または `PI_WEB_HOSTNAME` | バインドするホスト名 | `127.0.0.1` |
| `--no-open` または `PI_WEB_NO_OPEN=1` | ブラウザーを自動的に開かない | 自動的に開く |
| `PI_WEB_APP_NAME` | インストールした PWA の名前 | `Pi Web` |
| `PI_WEB_SKIP_VERSION_CHECK=1` | Pi Web の更新チェックを無効化 | 未設定 |
| `PI_WEB_ALLOWED_HOSTS` | Pi Web が受け付けるほかのホスト名（リバースプロキシのものなど）、カンマ区切り | 未設定 |
| `PI_WEB_FRAME_ANCESTORS` | Pi Web を iframe に埋め込めるオリジン、カンマ区切り | 同一オリジンのみ |
| `PI_WEB_WORKTREE_BASE_SUFFIX` | 新しい worktree を作成するフォルダ名の末尾 | `-worktrees` |
| `PI_WEB_PASSWORD` | ログイン用のパスワード。API クライアントはユーザー名 `pi` の Basic Auth を使用 | パスワードなし |
| `PI_WEB_IDLE_TIMEOUT_MS` | アイドル状態のセッションを閉じるまでのミリ秒。`0` で閉じない | `600000`（10 分） |
| `PI_WEB_SHUTDOWN_DEADLINE_MS` | 拡張機能が `session_shutdown` を処理できるミリ秒 | `5000`（5 秒） |
| `PI_CODEMODE_MAX_WORKERS` | すべてのセッションで同時に実行できる codemode スクリプト数。各スクリプトは最大 256 MB | `8` |

例：

```bash
pi-web -p 8080 --no-open
PI_WEB_APP_NAME='Work Pi' pi-web
```

### リモートアクセス

Pi Web にアクセスできる人は、エージェントを通じてこのコンピューターでコマンドを実行できます。デスクトップアプリでは、メニューの **Allow Access from Other Devices** を選んでパスワードを設定します。npm から実行する場合は、十分に長いランダムなパスワードを設定し、信頼できるネットワークでのみループバック以外のアドレスにバインドしてください：

```bash
PI_WEB_PASSWORD='十分に長いランダムなパスワード' pi-web --hostname 0.0.0.0
```

パスワードは接続を暗号化しません。インターネット経由で使う場合は、リバースプロキシによる HTTPS か VPN を使い、プロキシのホスト名を `PI_WEB_ALLOWED_HOSTS` に追加してください。

平文 HTTP ではブラウザーの接続は 6 本までなので、チャット、ターミナル、プレビューを多数開くとリクエストが待たされます。[Serving Pi Web over HTTP/2](./http2.md) を参照してください。

### Docker

このフォークはコンテナイメージを公開していません。チェックアウトしたディレクトリで `docker compose up --build` を実行してビルドしてください。Compose の例と保持すべきボリュームについては [Running Pi Web in Docker](./docker.md) を参照してください。

### HTTP プロキシ

モデルへのリクエストは `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY` のプロキシを経由します。

macOS または Linux：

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

## 注意事項

- **エージェントデータ**：Pi Web はデフォルトで `~/.pi/agent` の pi データを読み込みます。セッションファイルは `sessions/<encoded-cwd>/<timestamp>_<uuid>.jsonl` にあります。別の pi エージェントディレクトリを使用するには `PI_CODING_AGENT_DIR` を設定してください。
- **ファイルシステムへのアクセス**：Pi Web はエージェントデータディレクトリと、セッションに記録された作業ディレクトリを読み取れる必要があります。既存の pi セッションを共有する場合は、pi と同じファイルシステム環境で Pi Web を実行してください。
- **共有設定**：Models パネルは pi のモデル、設定、認証情報ストレージを使用するため、変更は両方のインターフェースに反映されます。開いているセッションでは、保存したモデルの変更はそのモデルを選び直したときに適用されます。
- **Code mode のワーカー**：pi 自体の上限は同時に 2 つのサンドボックスワーカーですが、Pi Web は `PI_CODEMODE_MAX_WORKERS` が未設定のとき 8 に引き上げます。ワーカーは Pi Web サーバー内のすべてのセッションとプロセス内サブエージェントで共有され、空きがない間は後続のスクリプトが最大 60 秒待機します。上限を変えるには、Pi Web を起動する前に `PI_CODEMODE_MAX_WORKERS` に整数を設定してください。各ワーカーのスクリプトは最大 256 MB を使用できます。
- **ファイルアクセスの範囲**：ファイルブラウザーは、Pi Web で選択した作業ディレクトリと、既知のプロジェクトまたはセッションルートに限定されます。汎用のファイルシステムブラウザーではありません。
- **Git worktree**：スイッチャーの表示条件、worktree の作成、削除時の動作については [Worktrees in Pi Web](./worktrees.md) を参照してください。
- **拡張機能の Web カード**：pi 拡張機能はツール呼び出しやコマンドを、チャット内やサイドのタブにカードとして描けます。pi CLI では従来どおり TUI です。2 つの例をインストールして新しいセッションを開くと、何を試せばよいか表示されます：

  ```bash
  pi install npm:@agegr/pi-ask-user
  pi install npm:@agegr/pi-tic-tac-toe
  ```

  `/ask-user-demo` ではエージェントがカードで選択式の質問をし、`/tic-tac-toe` ではエージェントと対戦する盤面が開きます。自作するには [Integration Hooks](./integrations.md#web-cards-for-extension-tools-and-commands) を参照してください。
- **pi プラグイン**：pi CLI 向けのプラグインはそのまま使えます。インストール方法、表示される場所、ターミナルとの違いは [Using pi Plugins in Pi Web](./extensions.md) を参照してください。
- **連携フック**：Pi Web を組み込むアプリはセッション行のコンテキストメニューを置き換えられ、サーバー側の pi 拡張機能はセッションのアイドル終了を防げます。[Integration Hooks](./integrations.md) を参照してください。

## 開発

```bash
npm install
npm run dev
```

開発サーバーは [http://127.0.0.1:30141](http://127.0.0.1:30141) で動作します。一般的なチェックは次のコマンドで実行します：

```bash
npm test
node_modules/.bin/tsc --noEmit
npm run lint
```

通常の開発中は `next build` または `npm run build` を実行しないでください。`.next/` に書き込まれ、開発サーバーに影響する可能性があります。ビルドはリリース作業時にのみ実行してください。

新機能に取りかかる前に、[Contributing](../CONTRIBUTING.md) で対象範囲とプルリクエスト前のチェック項目を確認してください。

コントリビューター向けガイド：[Internationalization](./i18n.md) と [Release process](./release.md)。

## リポジトリ構成

```text
app/             Next.js UI と API ルート
components/      React UI コンポーネント
hooks/           クライアントの状態と操作に関する hooks
lib/             セッション、エージェント、モデル、ファイル、Git、セキュリティのロジック
public/          静的アセットと PWA ファイル
bin/             npm CLI エントリポイントと起動オプションの解析
packaging/       macOS と Windows のデスクトップアプリ
docs/            ユーザーおよびコントリビューター向けの個別ガイド
demo/            GitHub Pages で公開する静的デモ（demo/README.md を参照）
```

開発メモと `docs/agents/` のトピックノートについては [AGENTS.md](../AGENTS.md) を参照してください。

## ライセンス

[MIT](../LICENSE)
