#!/usr/bin/env bash
# Claude Code status line: boxed, two rows.
# Row 1: model · effort · context bar · output style
# Row 2: dir (branch +dirty) · lines +/- · duration · cost · version · clock
input=$(cat)

j() { jq -r "$1 // empty" <<<"$input" 2>/dev/null; }

# Palette (Catppuccin-ish, truecolor)
R=$'\033[0m'; B=$'\033[1m'; DIM=$'\033[2m'
fg() { printf '\033[38;2;%sm' "$1"; }
MAUVE=$(fg "203;166;247"); BLUE=$(fg "137;180;250"); GREEN=$(fg "166;227;161")
YELLOW=$(fg "249;226;175"); RED=$(fg "243;139;168"); PEACH=$(fg "250;179;135")
TEAL=$(fg "148;226;213"); GRAY=$(fg "108;112;134"); PINK=$(fg "245;194;231")
SEP="${GRAY} │ ${R}"

# Model + effort
model=$(j '.model.display_name'); [ -z "$model" ] && model="?"
effort=$(j '.effort.level // .effort // .effort_level')
[ -z "$effort" ] && effort=$(jq -r '.effortLevel // empty' ~/.claude/settings.json 2>/dev/null)
[ -z "$effort" ] && effort="default"

# Context bar
ctx=$(jq -r '
  if .context_window.used_percentage != null then .context_window.used_percentage
  elif (.context_window.total_input_tokens != null and (.context_window.context_window_size // 0) > 0)
    then (.context_window.total_input_tokens * 100 / .context_window.context_window_size)
  else empty end | floor' <<<"$input" 2>/dev/null)
if [ -n "$ctx" ]; then
  if   [ "$ctx" -lt 50 ]; then c=$GREEN
  elif [ "$ctx" -lt 80 ]; then c=$YELLOW
  else c=$RED; fi
  filled=$(( ctx / 10 )); bar=""
  for i in $(seq 1 10); do [ "$i" -le "$filled" ] && bar+="▰" || bar+="▱"; done
  ctx_str="${c}${bar} ${ctx}%${R}"
else
  ctx_str="${GRAY}▱▱▱▱▱▱▱▱▱▱ ?${R}"
fi

style=$(j '.output_style.name')

# Directory + git
dir=$(j '.workspace.current_dir // .cwd')
dir_str="${dir/#$HOME/~}"
git_str=""
if branch=$(git -C "$dir" branch --show-current 2>/dev/null) && [ -n "$branch" ]; then
  dirty=""; [ -n "$(git -C "$dir" status --porcelain 2>/dev/null | head -1)" ] && dirty="${YELLOW}●${R}"
  git_str=" ${PINK} ${branch}${R}${dirty}"
fi

# Session stats
added=$(j '.cost.total_lines_added'); removed=$(j '.cost.total_lines_removed')
lines_str=""; [ -n "$added$removed" ] && lines_str="${GREEN}+${added:-0}${R} ${RED}-${removed:-0}${R}"
ms=$(j '.cost.total_duration_ms'); dur_str=""
if [ -n "$ms" ]; then s=$(( ${ms%.*} / 1000 )); dur_str="${TEAL}⏱ $((s/3600))h$(( (s%3600)/60 ))m${R}"; fi
cost=$(j '.cost.total_cost_usd'); cost_str=""
[ -n "$cost" ] && cost_str="${PEACH}$(printf '$%.2f' "$cost")${R}"
ver=$(j '.version'); ver_str=""; [ -n "$ver" ] && ver_str="${GRAY}v${ver}${R}"
clock="${GRAY}$(date +%H:%M)${R}"

join() { local out="" p; for p in "$@"; do [ -n "$p" ] && out+="${out:+$SEP}$p"; done; printf '%s' "$out"; }

# Segments in display order
seg=( "${MAUVE}${B}✦ ${model}${R}" "${BLUE}◆ ${effort}${R}" "$ctx_str" "${style:+${GRAY}✎ ${style}${R}}"
      "${BLUE}⌂ ${dir_str}${R}${git_str}" "$lines_str" "$dur_str" "$cost_str" )

# Rate limits + cache
pct() { local v=$1 c=$GREEN; [ "$v" -ge 50 ] && c=$YELLOW; [ "$v" -ge 80 ] && c=$RED; printf '%s%s%%%s' "$c" "$v" "$R"; }
h5=$(j '.rate_limits.five_hour.used_percentage'); d7=$(j '.rate_limits.seven_day.used_percentage')
rst=$(j '.rate_limits.five_hour.resets_at'); rst_str=""; [ -n "$rst" ] && rst_str=" ${GRAY}↻ $(date -r "${rst%.*}" +%H:%M)${R}"
hit=$(jq -r '.prompt_cache.hit_ratio // empty | . * 100 | floor' <<<"$input" 2>/dev/null)
fast=$(j '.fast_mode'); fast_str=""; [ "$fast" = "true" ] && fast_str="${YELLOW}» fast${R}"
seg+=( "${h5:+${GRAY}5h${R} $(pct "$h5")${rst_str}}" "${d7:+${GRAY}7d${R} $(pct "$d7")}"
       "${hit:+${TEAL}cache ${hit}%${R}}" "$fast_str" "$ver_str" "$clock" )

vis() { printf '%s' "$1" | sed $'s/\033\\[[0-9;]*m//g' | wc -m | tr -d ' '; }

# Pack segments into rows that fit the terminal (box borders take 4 cols, plus safety margin)
max=$(( ${COLUMNS:-120} - 8 )); rows=(); cur=""; curw=0
for p in "${seg[@]}"; do
  [ -z "$p" ] && continue
  pw=$(vis "$p")
  if [ -z "$cur" ]; then cur=$p; curw=$pw
  elif [ $(( curw + 3 + pw )) -le "$max" ]; then cur+="$SEP$p"; curw=$(( curw + 3 + pw ))
  else rows+=("$cur"); cur=$p; curw=$pw; fi
done
[ -n "$cur" ] && rows+=("$cur")

w=0; for r in "${rows[@]}"; do v=$(vis "$r"); [ "$v" -gt "$w" ] && w=$v; done
line=$(printf '─%.0s' $(seq 1 $(( w + 2 ))))

printf '%s╭%s╮%s\n' "$GRAY" "$line" "$R"
for r in "${rows[@]}"; do
  printf '%s│%s %s%*s %s│%s\n' "$GRAY" "$R" "$r" $(( w - $(vis "$r") )) '' "$GRAY" "$R"
done
printf '%s╰%s╯%s' "$GRAY" "$line" "$R"
