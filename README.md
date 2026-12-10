# claude-code-template

VCCP（Vibecoding Creator Program）後半 2-1（CB は CB3）で配布するテンプレート一式です。
Claude Code のセットアップ・ハーネス・セキュリティ・宿題プロンプトをまとめています。

> **CB Full（Claude Code 実践ブートキャンプ）の受講者へ**: このページではなく、[`cb/README.md`](cb/README.md) を開いてください。CB で使うファイルと順番をまとめています。

## このフォルダに入っているもの

| ファイル | 用途 | 使う場面 |
|---|---|---|
| `harness/harness-workflow.md` | ハーネスワークフロー定義（Planner→Generator→Evaluator） | 2-1 ハンズオン③（任意） |
| `security/SECURITY-SETUP.md` | セキュリティ設定の手順書（コピペ用プロンプト集） | 2-1 ハンズオン⑤ |
| `security/block-dangerous-commands.js` | 危険コマンド検知 Hook（Node 版・全OS対応） | 2-1 ハンズオン⑤ Step 3 |
| `templates/business_flow_breakdown_prompt.md` | 宿題用プロンプト（業務フロー文章化） | 2-1 の宿題 |
| `templates/global_claude_md_prompt.md` | グローバル `~/.claude/CLAUDE.md` 作成プロンプト | 2-1 ハンズオン③ Step 3 |
| `cb/README.md` | CB Full で、どの回にどのファイルを使うかの案内 | CB Full の受講者は最初に開く |
| `cb/.env.example`・`cb/.gitignore` | `.env`（鍵の置き場所）と `.gitignore` の見本。Google・Notion・Slack の例 | CB3・自分で API を呼ぶとき |
| `LICENSE` / `.gitignore` | ライセンス表記・Git管理設定 | 触らなくてOK |

## 使い方

→ 講義資料 2-1（`2-1_伝える・守る.md`）のハンズオン③以降の手順に従ってください。各ハンズオンで、このフォルダ内のどのファイルをどう使うか案内があります。

## 終わったら

このフォルダはFinderでゴミ箱に入れて削除してOKです。
（必要なファイルは `~/.claude/` 配下に既にコピー済みで、Desktop のこのフォルダがなくても設定は動き続けます）
