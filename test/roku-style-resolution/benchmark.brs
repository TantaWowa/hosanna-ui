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

sub Main()
    hs_core_init()
    config = __AppConfig_builder()
    config.constructor()

    child = hs_create_record([
        "title", "More", "width", 400, "height", 80, "enabled", true, "font", "Large",
        "horizontalAlignment", "start", "textColor", "#222222"
    ])
    card = hs_create_record([
        "id", "Card", "width", 720, "height", 640, "focusable", true, "title", "Featured",
        "horizontalAlignment", "start", "palette", ["#222222", "#d0d0d0", "#ffeecc"], "child", child
    ])
    urls = hs_create_record([
        "hero", "https://cdn/a@locale.png", "a", "pkg:/b@locale.avif", "b", "//cdn/@locale/a@locale.jpg",
        "c", "/js/ui@locale.png", "d", "HTTP://a/a@locale", "e", "user@locale.com", "f", "text@locale"
    ])
    poster = hs_create_record(["id", "poster", "width", 384, "height", 216])
    title = hs_create_record(["id", "title", "translation", [
        "{{constraint.pin(left, poster.right, 24)}}", "{{constraint.pin(top, poster.top, 0)}}"
    ]])
    label = hs_create_record(["id", "label", "width", "{{constraint.fillX(cell.left, cell.right, 0, 40)}}"])
    pins = hs_create_record(["$supportsDataMap", true, "views", hs_create_record(["base", [poster, title, label]])])
    workloads = [
        { name: "control", tree: card, count: 1800 }
        { name: "cards", tree: card, count: 350 }
        { name: "urls", tree: urls, count: 175 }
        { name: "pins", tree: pins, count: 40 }
    ]

    ' Reverse the order every other round and discard the two warm-ups.
    for round = -2 to 9
        sample = { round: round }
        for i = 0 to workloads.count() - 1
            index = i
            if round mod 2 <> 0 then index = workloads.count() - 1 - i
            workload = workloads[index]
            sample[workload.name] = measureStyles(config, workload)
        end for
        if round >= 0 then print "STYLE " + formatJson(sample)
    end for
end sub
