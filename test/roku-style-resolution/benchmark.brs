sub Main()
    hs_core_init()
    config = __AppConfig_builder()
    config.constructor()

    cards = cardWorkload()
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
        { name: "control", tree: cards.tree, count: 1800 }
        cards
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
