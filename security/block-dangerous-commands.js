#!/usr/bin/env node
// Claude Code PreToolUse hook: 破壊的コマンドをブロック（deny設定の二重化・保険）
// 全OS対応（Nodeで実行・jq/bash不要）。Node.js が必要（公式インストーラで入れた Claude Code は Node.js を含まないので、node -v で確認する）。
// 検知: rm再帰 / git push --force / git reset --hard / git clean -f / .env読み取り / SSH秘密鍵読み取り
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

  // [正規表現, ブロック理由]
  const rules = [
    [/git\s+push\s+.*(-f|--force)/, "git push --force は禁止されています"],
    [/git\s+reset\s+--hard/, "git reset --hard は禁止されています"],
    [/git\s+clean\s+-[a-zA-Z]*f/, "git clean -f は禁止されています"],
    [/(cat|less|more|head|tail|source|\.)\s+.*\.env/, ".envファイルへのアクセスは禁止されています"],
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

  for (const [re, msg] of rules) {
    if (re.test(command)) {
      process.stderr.write(`🚫 ブロック: ${msg}\n`);
      process.exit(2); // exit 2 = Claude Code はこのツール実行をブロックする
    }
  }
  process.exit(0);
});
