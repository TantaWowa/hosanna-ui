function measureCardLookups(config, workload, expected, cacheSize)
    config.setBounds({ maxEntries: cacheSize })
    if cacheSize > 0 then config.get("card")
    timer = createObject("roTimespan")
    samples = []
    for round = -workload.warmups to workload.batches - 1
        timer.mark()
        for i = 1 to workload.count
            result = config.get("card")
        end for
        elapsed = timer.totalMilliseconds()
        if formatJson(result) <> expected then throw "Public card differs from recursive resolution"
        if round >= 0 then samples.push(elapsed)
    end for
    return samples
end function

function styleEvidence(config)
    base = hs_create_record(["Title", "Upper", "title", "lower", "font", invalid, "callbacks", { "onMount": ["mount"], "onUnmount": ["clear"] }])
    label = {
        "id": "label", "text": "${data.title}", "color": "$(theme)", "opacity": "$(fade)"
        "visible": "${fn.show(true)}", "width": "computed.width", "horizAlign": "start"
        "uri": "pkg:/hero@locale.png", "translation": ["{{constraint.pin(""start"", ""cell.end"", 12, { min: 2 })}}", 4]
    }
    config.setConfig({
        "translations": { "ar": { "heading": "Title" } }
        "base": base
        "derived": { "$extends": "base", "$supportsDataMap": true, "title": "~locale.heading", "callbacks": { "onMount": ["show"] }, "views": [label] }
        "observed": { "color": "$(theme)", "observe": { "text": "caption" }, "opacity": "$(fade)" }
        "callback": { "text": "$(~locale.heading)" }
        "missingId": { "$supportsDataMap": true, "views": [{ "width": "{{constraint.matchSize(cell)}}" }] }
        "badOptions": { "$supportsDataMap": true, "views": [{ "id": "label", "width": "{{constraint.matchSize(""a,b"", { min: { x: 1, y: 2 } })}}" }] }
        "missingMap": { "views": [{ "id": "label", "width": "{{constraint.matchSize(cell)}}" }] }
    })
    config.setLocale("ar")
    errors = []
    for each key in ["missingId", "badOptions", "missingMap"]
        try
            config.get(key)
        catch err
            errors.push(err.message)
        end try
    end for
    return { resolved: config.get("derived"), observed: config.get("observed"), callback: config.get("callback"), errors: errors }
end function

sub Main()
    hs_core_init()
    config = __AppConfig_builder()
    config.constructor()
    workload = cardWorkload()
    workload.warmups = 2
    workload.batches = 4
    samples = []
    for round = -workload.warmups to workload.batches - 1
        batch = measureStyles(config, workload)
        if not batch.unchanged then throw "Recursive resolution changed its input or leaked state"
        if round >= 0 then samples.push(batch.ms)
    end for

    expected = formatJson(batch.result)
    config.setConfig({ card: workload.tree })
    cold = measureCardLookups(config, workload, expected, 0)
    warm = measureCardLookups(config, workload, expected, 1)

    evidence = styleEvidence(config)
    evidence.card = batch.result
    result = {
        "runToken": "__HS_PERF_RUN_TOKEN__", "scenario": "app-config-styles", "platform": "roku"
        "resolutionsPerBatch": workload.count, "warmupRuns": workload.warmups
        "requestedMeasuredRuns": workload.batches, "validMeasuredRuns": samples.count(), "invalidMeasuredRuns": 0
        "samples": samples, "uncachedLookupSamples": cold, "cachedLookupSamples": warm, "scenarioEvidenceSamples": [evidence]
    }
    print "HS_PERF_RESULT "; formatJson(result)
end sub
