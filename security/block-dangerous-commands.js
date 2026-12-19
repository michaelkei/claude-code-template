#!/usr/bin/env node
// Claude Code PreToolUse hook: 破壊的コマンドをブロック（deny設定の二重化・保険）
// 全OS対応（Nodeで実行・jq/bash不要）。Node.js が必要（公式インストーラで入れた Claude Code は Node.js を含まないので、node -v で確認する）。
// 検知: rm再帰 / git push --force / git reset --hard / git clean -f / 変更の破棄（git checkout -- ・git restore・git stash drop/clear）/ gh pr merge
//       （git -C などを挟んだ形も） / curl … | bash / .env を引数に取るコマンド（.env.example は除く） / SSH秘密鍵読み取り
//
// 使い方: ~/.claude/scripts/ に置き、~/.claude/settings.json の hooks.PreToolUse に
//   matcher "Bash|PowerShell"・command "node <このファイルの絶対パス>" で登録する。

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  let command = "";
  try {
    const data = JSON.parse(input || "{}");
    command = (data.tool_input && data.tool_input.command) || "";
  } catch {
    // 解析できなければ通す（フック自体で誤爆させない）
    process.exit(0);
  }
  if (!command) process.exit(0);

  // git の前に付くオプション（-C <フォルダ> / -c 設定=値 / -P / --git-dir= など）を外した形も作る。
  // 外さないと `git -C ~/app reset --hard` が素通りする（deny の前方一致も同じく素通りする）。
  // 判定は「元の文字列」と「外した文字列」の両方で行い、どちらかに当たれば止める
  // （外す処理が $(…) の中身まで消すので、外した文字列だけで判定すると、そこに隠した命令を見逃す）
  const ARG = String.raw`(?:"[^"]*"|'[^']*'|[^\s;|&()<>]+)`;
  const GLOBAL_OPT = new RegExp(
    String.raw`(^|[^\w.-])git\s+(?:-[Cc]\s*${ARG}|--(?:git-dir|work-tree|namespace|exec-path|config-env|super-prefix|list-cmds)(?:=${ARG}|\s+${ARG})|--[a-z][\w-]*(?:=${ARG})?|-[a-zA-Z]+)(?=[\s;|&()<>]|$)`,
    "g"
  );
  let git = command;
  for (let prev = ""; prev !== git; ) {
    prev = git;
    git = git.replace(GLOBAL_OPT, "$1git");
  }
  const variants = [command, git];
  // git push の引数だけを切り出して、-f / --force… / +ブランチ名（強制）を探す。
  // 行全体を見るとブランチ名の中の「-f」（my-feature など）で誤って止めてしまう。
  // フラグの直後が ) や > でも止める（`(git push --force)` `git push -f>/dev/null`）
  const isForcePush = variants.some((v) =>
    (v.replace(/["']/g, " ").match(/\bgit\s+push[^;|&\n]*/g) || []).some((seg) =>
      /(^|[\s(])(-[a-zA-Z]*f[a-zA-Z]*|--force([-=][\w=-]*)?)(?=[\s)}`><;|&]|$)|\s\+[^\s)}`><;|&]+/.test(seg)
    )
  );
  // 外し方に頼らない最後の守り: 引用符の中身を消した文字列で、git と危険な操作が同じ行にあれば止める。
  // `git -C $(…) reset --hard` のように値の形が想定外でも、オプションの種類を数え漏らしても止まる
  const FORCE_FLAG = /(^|[\s(])(-[a-zA-Z]*f[a-zA-Z]*|--force([-=][\w=-]*)?)(?=[\s)}`><;|&]|$)|\s\+[^\s)}`><;|&]+/;
  const unquoted = command.replace(/'[^']*'/g, " ").replace(/"[^"]*"/g, " ");
  const loosePush = [...unquoted.matchAll(/\bgit\b[^\n]*?\spush(?=[\s)]|$)([^;|&\n]*)/g)].some((m) => FORCE_FLAG.test(" " + m[1]));
  if (/\bgit\b[^\n]*\s(reset\s+--hard|clean\s+-[a-zA-Z]*f)/.test(unquoted)) {
    process.stderr.write("🚫 ブロック: git reset --hard / git clean -f は禁止されています\n");
    process.exit(2);
  }
  if (isForcePush || loosePush) {
    process.stderr.write("🚫 ブロック: git push --force（強制送信）は禁止されています\n");
    process.exit(2);
  }

  // [正規表現, ブロック理由]
  const rules = [
    [/git\s+reset\s+--hard/, "git reset --hard は禁止されています"],
    [/git\s+clean\s+-[a-zA-Z]*f/, "git clean -f は禁止されています"],
    // ダウンロードしたものをそのままシェルに渡す（curl … | bash など）。
    // deny の Bash(curl * | sh) は「|」で区切ってから照合されるため効かない。ここで止める
    [/\b(curl|wget)\b[^;&\n]*\|\s*(sudo\s+)?(\/\S*\/)?(ba|z|da|k|fi)?sh\b/, "ダウンロードしたスクリプトをそのまま実行する（curl … | bash）のは禁止されています。先に保存して中身を確認してください"],
    // まだコミットしていない変更を消す操作（取り消せない）。git restore --staged（取り消しの準備だけ）は通す
    [/\bgit\s+checkout\s+(?:[^;|&\n]*\s)?--(?=\s|$)|\bgit\s+checkout\s+\.(?=[\s;|&]|$)/, "変更を破棄する git checkout -- / git checkout . は禁止されています"],
    [/\bgit\s+stash\s+(drop|clear)\b/, "退避した変更を消す git stash drop / clear は禁止されています"],
    [/\bgh\s+pr\s+merge\b/, "gh pr merge（取り消せない統合）は禁止されています。GitHub の画面で中身を見てから自分で押してください"],
    [/(cat|less|more|head|tail)\s+.*\.ssh\/id_/, "SSH秘密鍵へのアクセスは禁止されています"],
    // --- PowerShell 系（Windows では Claude Code が PowerShell を主なシェルとして使う） ---
    [/(^|[;&|]\s*)(Remove-Item|ri|rd|rmdir|del|erase)\b[^|;&]*\s-(Recurse|Force|r\b|fo\b)/i, "Remove-Item の再帰・強制削除は禁止されています"],
    [/(Invoke-Expression\b|\|\s*iex\b)/i, "ダウンロードしたスクリプトの実行（Invoke-Expression / iex）は禁止されています"],
    [/(Get-Content|gc|type)\s+[^|;&]*\.env/i, ".envファイルへのアクセスは禁止されています"],
    [/(Get-Content|gc|type)\s+[^|;&]*\.ssh[\\/]id_/i, "SSH秘密鍵へのアクセスは禁止されています"],
    [/Start-Process\b[^|;&]*-Verb\s+RunAs/i, "管理者権限での実行（Start-Process -Verb RunAs）は禁止されています"],
  ];

  // rm の再帰削除（-rf / -f -r / -R / --recursive / rm x -r / /bin/rm / xargs rm など）。
  // 引用符の中の文章（コミット文など）は消してから見る。bash -c や ssh に渡した中身は、引用符を空白にして見る
  const flag = String.raw`rm\s(?:[^;|&\n]*\s)?(?:-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)(?=[\s)};|&` + "`" + String.raw`]|$)`;
  const head = String.raw`(?:^|[;&|({\n` + "`" + String.raw`]|\s(?:then|do|else|exec|-exec|-execdir)\s)\s*(?:(?:xargs|command|env|nohup|time)\s+(?:[^;|&\n]*\s)?)?(?:\\|[^\s;|&]*\/)?`;
  const bare = command.replace(/'[^']*'/g, "").replace(/"[^"]*"/g, "");
  const wrapped = /(^|[;&|]\s*)(ssh|eval|(ba|z)?sh\s+-c)\s/.test(command);
  if (new RegExp(head + flag).test(bare) || (wrapped && new RegExp(String.raw`\b` + flag).test(command.replace(/["']/g, " ")))) {
    process.stderr.write("🚫 ブロック: rm の再帰削除（-r / -R / --recursive）は禁止されています\n");
    process.exit(2);
  }

  // git restore は、--staged（-S）だけを付けた「取り消しの準備」だけ通す。--worktree（-W）が付く・--staged が無い形は変更を消すので止める。
  // 引用符の中身とコメント（# 以降）は消してから見る（"--staged" や # --staged で通り抜けさせない）
  const restoreBad = variants.some((v) =>
    (v.match(/\bgit\s+restore\b[^;|&\n]*/g) || []).some((seg) => {
      // 通すのは「git restore --staged（または -S）[--] <ファイル…>」の形だけ。ほかのオプションが1つでもあれば止める
      // （--work のような略し方や -sS のような並べ方で、変更を消す指定が紛れ込むのを防ぐ）
      const args = seg.replace(/\s#.*$/, "").trim().split(/\s+/).slice(2);
      const staged = args.some((a) => a === "--staged" || a === "-S");
      // 引数は、ふつうのパス文字だけ（引用符・$・{ }・* などを含むものは、展開後が読めないので止める）
      const onlySafe = args.every((a) => a === "--staged" || a === "-S" || a === "--" || (/^[\w.\/@+-]+$/.test(a) && !a.startsWith("-")));
      return !(staged && onlySafe);
    })
  );
  if (restoreBad) {
    process.stderr.write("🚫 ブロック: 変更を破棄する git restore は禁止されています（--staged だけは使えます）\n");
    process.exit(2);
  }

  // .env を引数に取るコマンドはすべて止める（cat に限らず grep・cp・python などでも中身が読めるため）。
  // 引用符と \ を外した形で見る（.en''v や .e\nv も .env に戻る）。ワイルドカード（.env* / .e?v / {.env,x}）も止める。
  // 通すのは、見本の .env.example と、「echo / printf … >> .gitignore」だけの1命令（中に $( や ` があれば通さない）。
  // プログラムの中から読む経路までは止まらない
  const ENV_ARG = /(^|[\s=:\/<>(`{,])\.env(?:\.(?!example(?![\w.-]))[\w.-]+)?(?=$|[\s)<>;|&`*?[{},])/;
  const ENV_NAMES = [".env", ".env.local", ".env.production", ".env.development"];
  const globHitsEnv = (pat) => {
    const alts = [];
    const m = pat.match(/^(.*?)\{([^{}]*)\}(.*)$/);
    if (m) m[2].split(",").forEach((x) => alts.push(m[1] + x + m[3])); else alts.push(pat);
    return alts.some((a) => {
      if (!a.startsWith(".") && !a.startsWith("[")) return false;
      const re = a.replace(/[.+^$()|\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, ".").replace(/\[!/g, "[^");
      try { return ENV_NAMES.some((n) => new RegExp("^" + re + "$").test(n)); } catch { return true; }
    });
  };
  const ansi = (s) => s.replace(/\\x([0-9a-fA-F]{1,2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{1,4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
  // $'…' の中に \ の書き方があるものは、戻しきれない書き方（\U・\c など）で隠せるので、まとめて止める
  if (/\$'(?:[^'\\]|\\.)*\\(?:[^'\\]|\\.)*'/.test(command)) {
    process.stderr.write("🚫 ブロック: $'…' の中で \\ を使う書き方は禁止されています（中身を読めないため）\n");
    process.exit(2);
  }
  const decoded = command.replace(/\$'((?:[^'\\]|\\.)*)'/g, (_, s) => ansi(s)).replace(/\$"/g, '"');
  const deq = decoded.replace(/\\(.)/g, "$1").replace(/['"]/g, "");
  const envSeen = deq.split(/&&|\|\||[;|&\n]/).some((s) => {
    if (/^\s*(echo|printf)\s[^>$`<]*>>?\s*[\w.\/~-]*\.gitignore\s*$/.test(s)) return false;
    if (ENV_ARG.test(s)) return true;
    return s.split(/[\s=:<>()`]+/).some((tok) => {
      const base = tok.split("/").pop();
      if (!/[*?[\]{}$]/.test(base)) return false;
      if (globHitsEnv(base)) return true;
      // 迷ったら止める: 展開される記号（{ } , * ? [ ] $変数）を取り除くと「.」の後に e・n・v が順に並ぶものは止める
      const flat = base.replace(/\$\{?\w*\}?/g, "").replace(/[{}\[\]*?,$]/g, "");
      return /\.[^.]*e[^.]*n[^.]*v/i.test(flat);
    });
  });
  if (envSeen) {
    process.stderr.write("🚫 ブロック: .env ファイルを扱うコマンドは禁止されています（見本の .env.example は使えます）\n");
    process.exit(2);
  }

  for (const [re, msg] of rules) {
    if (variants.some((v) => re.test(v))) {
      process.stderr.write(`🚫 ブロック: ${msg}\n`);
      process.exit(2); // exit 2 = Claude Code はこのツール実行をブロックする
    }
  }
  process.exit(0);
});
