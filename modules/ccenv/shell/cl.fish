function cl --description 'Claude Code with a minimal profile; add +<extra> (see cl help)'
    set -l profile $HOME/.claude-clean
    set -l installed $HOME/.claude/plugins/installed_plugins.json
    test -f $installed; or set installed /dev/null

    set -l extras
    while set -q argv[1]; and string match -q -- '+*' $argv[1]
        set -a extras (string sub -s 2 -- $argv[1])
        set -e argv[1]
    end

    # profile.json is managed by ccenv; without it cl keeps these defaults.
    set -l config '{"always":["mcp:engram"],"extras":{"renab":["plugin:*@mides-renab"],"aws":["mcp:aws"],"docs":["mcp:docs"],"code":["mcp:code"]}}'
    test -f $profile/profile.json; and set config (cat $profile/profile.json)
    if not printf '%s\n' $config | jq -e . >/dev/null 2>&1
        echo "cl: invalid $profile/profile.json" >&2
        return 1
    end

    if test (count $argv) -eq 1; and test "$argv[1]" = help; and not set -q extras[1]
        __cl_help $profile $installed "$config"
        return
    end

    for extra in $extras
        if not printf '%s\n' $config | jq -e --arg x $extra '.extras | has($x)' >/dev/null
            set -l valid (printf '%s\n' $config | jq -r '.extras | keys | map("+" + .) | join(" ")')
            echo "cl: unknown extra '+$extra' (valid: $valid)" >&2
            return 1
        end
    end

    set -l program '
        def re: gsub("[.]"; "[.]") | gsub("[*]"; ".*");
        def covers($id): . as $refs
            | ($refs | index("!" + $id)) == null
              and any($refs[] | select(startswith("!") | not); . as $p | $id | test("^" + ($p | re) + "$"));
        ($installed[0].plugins // {}) as $plugins
        | ($profile.always, ($ARGS.positional[] | $profile.extras[.])) as $refs
        | $refs[] | select(startswith("!") | not) as $ref
        | ($ref | capture("^(?<kind>[^:]*):(?<name>.*)$")) as $r
        | if $r.kind == "plugin" then
            $plugins | keys_unsorted[] | . as $id | ("plugin:" + $id) as $full
            | select(($refs | covers($full)) and ([$ref] | covers($full)))
            | "plugin\t" + ($plugins[$id] | (map(select(.scope == "user"))[0] // .[0]).installPath)
          else select($refs | covers($ref)) | $r.kind + "\t" + $r.name end'
    set -l entries (jq -rn --argjson profile "$config" --slurpfile installed $installed $program --args $extras)
    or return 1

    set -l mcp
    set -l dirs
    for entry in $entries
        set -l pair (string split -m1 \t -- $entry)
        switch $pair[1]
            case mcp
                set -l file $profile/mcp/$pair[2].json
                contains -- $file $mcp; or set -a mcp $file
            case skill
                set -l dir $profile/skill-packs/$pair[2]
                contains -- $dir $dirs; or set -a dirs $dir
            case plugin
                contains -- $pair[2] $dirs; or set -a dirs $pair[2]
        end
    end

    set -l options
    set -q mcp[1]; and set options --mcp-config $mcp
    set -a options --strict-mcp-config
    for dir in $dirs
        set -a options --plugin-dir $dir
    end

    env CLAUDE_CONFIG_DIR=$profile ENABLE_CLAUDEAI_MCP_SERVERS=false claude $options $argv
end

function __cl_help --argument-names profile installed config
    echo 'Usage: cl [+extra ...] [claude options]

  cl                    minimal profile
  cl +a +b              add one or more extras
  cl +a --continue      reopen the last conversation with an extra
  cl help               this help (cl --help shows the options of claude)

What each one loads:'

    set -l program '
        def re: gsub("[.]"; "[.]") | gsub("[*]"; ".*");
        def names($refs):
            ($refs | map(select(startswith("!") | not))) as $in
            | ($refs | map(select(startswith("!"))[1:])) as $out
            | (($in | map(select(contains("*") | not)))
               + [($installed[0].plugins // {}) | keys_unsorted[] | "plugin:" + .
                  | select(. as $id | any($in[] | select(contains("*")); . as $p | $id | test("^" + ($p | re) + "$")))])
            | unique | . - $out;
        (["always", $profile.always], ($profile.extras | to_entries | sort_by(.key)[] | ["+" + .key, .value]))
        | "title\t" + .[0],
          (names(.[1]) | if length == 0 then "empty\t" else .[] | sub(":"; "\t") end)'
    set -l lines (jq -rn --argjson profile "$config" --slurpfile installed $installed $program)
    or return 1

    for line in $lines
        set -l pair (string split -m1 \t -- $line)
        switch $pair[1]
            case title
                printf '\n  %s\n' $pair[2]
            case empty
                echo '    (empty)'
            case mcp
                # The file name is only a label; show the servers inside it, never their config.
                set -l servers (jq -r '.mcpServers | keys[]' $profile/mcp/$pair[2].json 2>/dev/null)
                set -q servers[1]; or set servers $pair[2]
                printf '    %-8s%s\n' mcp (string join ', ' $servers)
            case '*'
                printf '    %-8s%s\n' $pair[1] (string split -m1 @ -- $pair[2])[1]
        end
    end

    printf '\nChange them with ccenv.\n'
end
