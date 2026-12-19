# セキュリティ設定（VCCP 2-1 ハンズオン⑤ / CB Full は CB3）— コピペで完了

このファイルの **配布プロンプト** をコピーして Claude Code に貼るだけで、セキュリティの土台が整います。
スライドからコピーすると崩れやすいので、**このファイルから直接コピー**してください。

- **1（必須）** … メルカリ基準の物理ブロック（全OS共通）
- **2（ハンズオン⑤ Step 3）** … deny を二重化する危険コマンド検知 Hook（全OS対応／Hooks の詳細は 2-3）

> Windows の方へ: **1 は全OSで動きます**（`settings.json` だけ）。2 も Node 版なので Windows / Mac / Linux すべてで動きます（Node.js が必要。`node -v` で確認し、無ければ事前準備の推奨バージョンを入れる）。

---

## 1.（必須）deny リスト ＋ bypass 無効化

**何をするか**: `~/.claude/settings.json` に「絶対に実行させないコマンド／ファイル」を登録し、
危険な bypass モード（`--dangerously-skip-permissions`）の起動自体を機械的に封じます。

📋 **配布プロンプト**（これをコピーして Claude Code に貼る）:

```
~/.claude/settings.json を作成してください（すでにある場合は既存の deny を壊さず追記マージ）。
permissions.deny に次の項目を登録し、permissions.disableBypassPermissionsMode を "disable" にしてください。
完了後、~/.claude/settings.json の中身を表示してください。

deny に入れる項目（先頭の // は「パソコン全体」を意味します。省略しないでください）:
- Read(//**/.ssh/**) / Edit(//**/.ssh/**)
- Read(//**/.aws/**) / Edit(//**/.aws/**)
- Read(//**/*.pem) / Edit(//**/*.pem)
- Read(//**/.env) / Read(//**/.env.*) / Edit(//**/.env) / Edit(//**/.env.*)
- Bash(rm -rf *) / Bash(rm -r *) / Bash(rm -fr *) / Bash(rm -f -r *)
- Bash(rm -R *) / Bash(rm -Rf *) / Bash(rm -fR *) / Bash(rm --recursive *)
- Bash(sudo *)
- Bash(git push --force*) / Bash(git push -f*)
- Bash(git reset --hard*) / Bash(git clean *)
- Bash(git checkout -- *) / Bash(git stash drop*) / Bash(git stash clear*) / Bash(gh pr merge*)

Windows の方は、上の Bash(...) をそのまま入れたうえで、次の PowerShell(...) も追加してください。
Windows では Claude Code が PowerShell を主なシェルとして使うため、Bash(...) だけでは素通りします:
- PowerShell(Remove-Item *)
- PowerShell(Invoke-Expression *)
- PowerShell(sudo *) / PowerShell(Start-Process *RunAs*)
- PowerShell(git push --force*) / PowerShell(git push -f*)
- PowerShell(git reset --hard*) / PowerShell(git clean *)
- PowerShell(git checkout -- *) / PowerShell(git stash drop*) / PowerShell(git stash clear*) / PowerShell(gh pr merge*)

Write(...) というルールは追加しないでください（Claude Code の仕様上そのルールは照合されず、
起動時に警告が出ます）。Edit(...) が書き込み系すべてをカバーします。

あわせて、同じ settings.json のトップレベルに次の2つも入れてください:
- "cleanupPeriodDays": 30
- "env": { "DISABLE_FEEDBACK_COMMAND": "1" }
```

> **この2つは何をしているか**
> - `cleanupPeriodDays` … PCの中に残る会話ログ（`~/.claude/projects/`）の保存日数。既定と同じ30日を明示しておき、短くしたい人は数字を変えるだけで済むようにしています
> - `DISABLE_FEEDBACK_COMMAND` … `/feedback`・`/bug`・`/share` を無効にします。これらはClaude Code自体の不具合をAnthropicに報告するコマンドで、**打つと会話履歴（AIが読んだファイルの中身を含む）が送信され5年間保持**されます。業務データを扱う人が誤って打たないよう、最初から止めておきます

**完了確認**: `~/.claude/settings.json` に `deny` と `disableBypassPermissionsMode: "disable"` が入っていればOK。

> ⚠️ **先頭の `//` を省略しないでください**（2026-07-30 更新）
>
> `Read(**/.env)` と書くと、**Claude Code を起動したフォルダの下しか守られません**。別の案件フォルダやホーム直下の `.env` は素通りします。`//` を付けるとパソコン全体が対象になります。
>
> 鍵も**ファイル名ではなく置き場所で**守ります。`~/.ssh/id_*` では `id_` で始まらない鍵（`my-server-key` など）が守られないためです。

> これでメルカリ社「Claude Code Meetup Tokyo 2026」発表の5項目（bypass禁止 / curl確認 / .env禁止 / sudo禁止 / セキュリティポリシー埋め込み）の土台が揃います（ポリシー埋め込みはハンズオン④のグローバル CLAUDE.md 側、curl確認は 2 の Hook 側）。
>
> `curl … | bash`（ダウンロードしたものをそのまま実行）は deny では止まりません。Claude Code は deny を照合する前にコマンドを `|` や `&&` で区切って1つずつ見るので、`Bash(curl * | bash)` と書いても一致しないためです。これは 2 の Hook で止めます。
>
> deny に入れるかどうか迷ったら、**「一度間違えたら取り消せるか？」** で決めます。消す・上書きする・送る・鍵を読む、のように取り消せない操作が deny の候補です（`git checkout --` や `git stash drop` は、まだ保存していない変更を消すので入れてあります）。

> **auto モードとの関係**: 今の Claude Code は auto モードで始まります。auto では、まず settings.json の allow / ask / deny が照合され、当たらなかった操作だけを見張り役の AI（分類器）が判断します。**deny は auto でも必ず効きます。** 逆に allow に書いた操作は、見張り役も通らずに実行されます。確認画面で「Yes, and don't ask again（今後は聞かない）」を選ぶと、その許可が `.claude/settings.local.json` に溜まっていくので、月に1回は `/permissions` で一覧を見て、要らない許可を消してください。`Bash(git push *)` のような広い allow は `git push --force` にも当たるので書かないでください。見張り役が止める操作を足したいときは `/auto-mode-setup`（発展）を使います。

---

## 2. 危険コマンド検知 Hook で二重化（2-1 ハンズオン⑤ Step 3）

**何をするか**: deny がまれに効かない不具合報告（GitHub #8961 等）の「保険」として、
コマンド実行の直前に内容を検査し、危険なものを止める **PreToolUse の Hook** を足します。
**Hooks の仕組みは 2-3 で詳しく扱います**ので、ここは「入れておくだけ」でOK。

- 検知内容: `rm` の再帰削除（`-rf` / `-r` / `-f -r` / `-R` / `--recursive` / `/bin/rm` などの書き換えも） / `git push --force`（`+main` のような強制送信も） / `git reset --hard` / `git clean -f` / まだ保存していない変更の破棄（`git checkout --`・`git restore`・`git stash drop`）/ `gh pr merge`（どれも `git -C フォルダ` を挟んだ形も） / `curl … | bash`（ダウンロードしたものをそのまま実行） / `.env` を扱うコマンド（`cat` に限らず `grep`・`cp`・`python` なども。見本の `.env.example` は使える） / SSH秘密鍵読み取り
- **Node 版なので全OS対応・jq不要**（Node.js が必要。公式インストーラで入れた Claude Code は Node.js を含まない）
- 実体ファイルは同梱の `security/block-dangerous-commands.js`

📋 **配布プロンプト**（これをコピーして Claude Code に貼る）:

```
このプロジェクト内の security/block-dangerous-commands.js を、私の Claude 設定の
スクリプト用ディレクトリ（~/.claude/scripts/ ）にコピーしてください。
次に ~/.claude/settings.json の hooks.PreToolUse に、matcher "Bash|PowerShell" で
「node <コピー先の絶対パス>」を実行する hook として登録してください
（私のOSに合った正しい絶対パス表記で。既存の設定は壊さず追記）。
登録後、Claude Code の再起動を促し、危険コマンド（例: rm -rf ./dummy）が
🚫 でブロックされることを1回だけテストしてください。
```

**完了確認**: Claude Code を再起動後、`rm -rf ./dummy` 等を依頼して「🚫 ブロック」と出れば成功。

> この Hook は deny と役割が重なる「保険」です。**1（deny）だけでも標準は確保されますが、1と2の両方を入れるのが確実です。**
> deny の `Bash(...)` は書いた文字列の前方一致で判定するため、`rm -rf` と書いたルールは、綴りを変えた形までは捕まえません（よくある形は 1 に登録してあります）。2 の Hook は `rm` の引数全体を見て判定するので、`/bin/rm -rf`・`xargs rm -rf` などの書き換えにも反応します（2026-12-03 に強化。それより前の版を入れた人は、1 と 2 をもう一度入れ直してください）。`find -delete` や、Python などのプログラムが自分で消す経路は、どちらでも止まりません。
> （Windows 側の `PowerShell(...)` はエイリアスを正規化して判定するので、`Remove-Item` と書いたルールが `rm` `del` `erase` にも効きます）`sudo` は deny 側でブロック済みのため、この Hook には含めていません。`curl | bash` は deny では止まらないので、この Hook が止めます（deny と Hook で全体をカバーする設計）。

---

## 3.（任意）プロジェクトごとの deny — 取り消せないデータベース操作を止める

1 と 2 はパソコン全体に効く守りです。アプリを作っているプロジェクトでは、そのプロジェクトだけで危ない操作も止めておきます。代表は、クラウドのデータベースを消すコマンドです（Supabase の `db reset` はデータを全部消して作り直すので、取り消せません）。

📋 **配布プロンプト**（アプリのプロジェクトのフォルダで Claude Code を起動してから貼る）:

```
このプロジェクトの .claude/settings.json を作成してください（すでにある場合は既存の設定を壊さず追記マージ）。
permissions.deny に次の項目を登録し、完了後に中身を表示してください。
- Bash(npx supabase db reset*) / Bash(supabase db reset*)
- Bash(npx supabase db push*) / Bash(supabase db push*)
```

> `db push`（作ったテーブルの変更を本番に送る）も止めています。送るときは、中身を確かめてから自分のターミナルで打ちます。ブループリントの AGENTS.md にある「クラウドの DB に db reset・drop・truncate をしない」は文章のお願いなので、こちらで仕組みとしても止めておきます。
