#!/usr/bin/env bash

# 用法：bash log.sh 日志路径 阶段 决策 理由 证据 结果。只追加，过滤换行和表格公式前缀。
set -euo pipefail

if [ "$#" -ne 6 ]; then
	printf 'usage: log.sh <logfile> <phase> <decision> <why> <evidence> <result>\n' >&2
	exit 1
fi

case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*)
        MSYS2_ARG_CONV_EXCL='*' exec pwsh -NoProfile -File "$(cygpath -w "$(dirname "$0")/log.ps1")" "$(cygpath -w "$1")" "${@:2}"
        ;;
esac

logfile="$1"
shift

logdir="$(dirname "$logfile")"
if [ -n "$logdir" ] && [ "$logdir" != "." ] && [ ! -d "$logdir" ]; then
	mkdir -p "$logdir"
fi

if [ ! -s "$logfile" ]; then
	printf 'ts\tphase\tdecision\twhy\tevidence\tresult\n' >> "$logfile"
fi

ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

clean() {
	local v
	v=$(printf '%s' "$1" | tr '\t\n\r' '   ')
	if [[ $v =~ ^[[:space:]]*[=+@-] ]]; then
		printf "'%s" "$v"
	else
		printf '%s' "$v"
	fi
}
printf '%s\t%s\t%s\t%s\t%s\t%s\n' \
	"$ts" "$(clean "$1")" "$(clean "$2")" "$(clean "$3")" "$(clean "$4")" "$(clean "$5")" \
	>> "$logfile"
