#!/usr/bin/env bash
# Chạy một worker `claude -p` không tương tác, ghi log và mã thoát vào <log>.done
# Dùng: bash scripts/agent/run-worker.sh <deepseek|sonnet> <thư-mục-làm-việc> <tệp-prompt> <tệp-log>
# - deepseek: qua gateway cục bộ 127.0.0.1:8790, model opencode-go/deepseek-v4.1-flash
#   (cảnh báo "unrecognized_model" là bình thường).
# - Worker bị cấm push, reset --hard, đổi sang main, xoá nhánh/worktree, deploy.
set -u
kind="$1"; cwd="$2"; prompt_file="$3"; log="$4"
rm -f "$log.done"
deny=(--disallowedTools
  "Bash(git push:*)" "Bash(git reset --hard:*)" "Bash(git checkout main:*)" "Bash(git switch main:*)"
  "Bash(git branch -D:*)" "Bash(git worktree remove:*)" "Bash(git clean:*)" "Bash(git stash:*)"
  "Bash(vercel:*)" "Bash(supabase:*)" "Bash(firebase:*)")
cd "$cwd" || { echo 97 > "$log.done"; exit 97; }
case "$kind" in
  deepseek) export ANTHROPIC_BASE_URL=http://127.0.0.1:8790; cmd=(claude -p --model opencode-go/deepseek-v4.1-flash) ;;
  sonnet)   cmd=(claude -p --model sonnet) ;;
  *) echo 98 > "$log.done"; exit 98 ;;
esac
timeout 5400 "${cmd[@]}" --strict-mcp-config --dangerously-skip-permissions "${deny[@]}" < "$prompt_file" > "$log" 2>&1
code=$?
echo "$code" > "$log.done"
exit "$code"
