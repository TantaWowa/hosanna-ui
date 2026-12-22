' Include calls, type checks and recursion in the control. A shallow copy
' disproportionately measures dictionary speed on different CI hosts.
function copyStyleTree(value)
    kind = type(value)
    if kind = "roAssociativeArray"
        result = {}
        result.setModeCaseSensitive()
        for each key in value
            result[key] = copyStyleTree(value[key])
        end for
        return result
    else if kind = "roArray"
        items = []
        for each item in value
            items.push(copyStyleTree(item))
        end for
        return items
    end if
    return value
end function

function measureStyles(config, workload)
    tree = workload.tree
    count = workload.count
    seen = {}
    before = formatJson(tree)
    timer = createObject("roTimespan")
    timer.mark()
    if workload.name = "control"
        for i = 1 to count
            result = copyStyleTree(tree)
        end for
    else
        ' Exercise the recursion itself on every iteration, bypassing the public cache.
        for i = 1 to count
            result = config.resolveNestedStyles(tree, seen, invalid)
        end for
    end if
    ms = timer.totalMilliseconds()
    unchanged = before = formatJson(tree) and seen.count() = 0 and config.activeDataMap = invalid
    if workload.name = "control" then unchanged = unchanged and before = formatJson(result)
    return { count: count, ms: ms, unchanged: unchanged, result: result }
end function

function cardWorkload()
    child = hs_create_record([
        "title", "More", "width", 400, "height", 80, "enabled", true, "font", "Large",
        "horizontalAlignment", "start", "textColor", "#222222"
    ])
    tree = hs_create_record([
        "id", "Card", "width", 720, "height", 640, "focusable", true, "title", "Featured",
        "horizontalAlignment", "start", "palette", ["#222222", "#d0d0d0", "#ffeecc"], "child", child
    ])
    return { name: "cards", tree: tree, count: 350 }
end function
