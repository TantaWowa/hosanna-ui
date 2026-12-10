sub init()
    m.comparison = m.top.FindNode("comparisonFill") <> invalid
    m.video = m.top.FindNode("video")
    if m.video.HasField("seekMode") then m.video.seekMode = "accurate"
    m.worker = m.top.FindNode("worker")
    m.poster = m.top.FindNode("baked")
    m.fallback = m.top.FindNode("fallback")
    m.underlay = m.top.FindNode("underlay")
    m.labelSubmitMs = 0
    m.posterLoadMs = 0
    m.posterStartMs = 0
    m.fallbackKey = ""
    m.fallbackStartedAt = 0
    m.fallbackCount = 0
    m.lastFallbackMs = 0
    m.caption = m.top.FindNode("caption")
    m.tick = m.top.FindNode("tick")
    m.catalog = invalid
    m.cues = []
    m.cache = {}
    m.order = []
    m.failed = {}
    m.capacityBlocked = {}
    m.generation = 1
    m.serial = 0
    m.inFlight = false
    m.cacheBytes = 0
    m.cacheLimit = 8
    m.cacheBudget = 16 * 1024 * 1024
    m.cacheHits = 0
    m.cacheMisses = 0
    m.stale = 0
    m.evictions = 0
    m.lastBakeMs = 0
    m.lastTiming = ""
    m.glyphCount = 0
    m.glyphBytes = 0
    m.warmComplete = false
    m.benchmarkPending = false
    m.comparisons = []
    m.strategyIndex = 0
    m.strategies = ["round", "glyph", "line8", "underlay", "labels", "native"]
    m.strategyNames = ["Round reference", "Cached glyphs", "8 line offsets", "Larger underlay", "Live Label pair", "Roku native captions"]
    m.nativeActive = false
    m.nativeSizeIndex = 1
    m.nativeSizes = ["Small", "Medium", "Large"]
    m.nativeUniform = true
    m.nativeColors = ["White", "White", "Yellow", "Cyan"]
    m.trackUris = { stress: "pkg:/subtitles/layout-stress.srt", bunny: "pkg:/subtitles/big-buck-bunny.srt" }
    m.video.suppressCaptions = true
    m.lastError = ""
    m.lastMetrics = ""
    m.lastCue = -2
    m.active = -1
    m.displayKey = ""
    m.displayMode = "waiting for worker"
    m.pendingKey = ""
    m.position = 0.0
    m.paused = false
    m.seeking = false
    m.seekTarget = 0.0
    m.seekClock = CreateObject("roTimespan")
    m.uiClock = CreateObject("roTimespan")
    m.lastStatsAt = -1000
    m.menuVisible = false
    m.selected = 0
    m.track = "stress"
    m.prefetch = true
    m.forceFallback = false
    m.delayMs = 0
    m.controlsVisible = false
    m.foregroundIndex = 0
    m.outlineIndex = 0
    m.alignIndex = 1
    m.colors = [&hDCDCDCFF, &hFFFFFFFF, &hFFE066FF, &h65E8FFFF]
    m.colorNames = ["Light grey", "White", "Yellow", "Cyan"]
    m.outlines = [&h000000FF, &h14284FFF, &hFFFFFFFF, &h901070FF]
    m.outlineNames = ["Black", "Navy", "White", "Magenta"]
    m.alignments = ["left", "center", "right"]
    m.options = { size: 48, spacing: 0.0, lineHeight: 112, outline: 2.5, wrapPercent: 80, bottom: 60, offsetX: 0, picturePercent: 100 }
    m.top.FindNode("menu").visible = false
    m.statsRows = []
    for i = 0 to 12
        row = m.top.FindNode("stats").CreateChild("Label")
        font = CreateObject("roSGNode", "Font")
        font.uri = "pkg:/fonts/Poppins-Medium.ttf"
        font.size = 21
        row.font = font
        row.width = 960
        row.height = 36
        row.translation = [0, i * 31]
        m.statsRows.Push(row)
    end for
    m.menuRows = []
    for i = 0 to 20
        row = m.top.FindNode("settings").CreateChild("Label")
        font = CreateObject("roSGNode", "Font")
        font.uri = "pkg:/fonts/Poppins-Medium.ttf"
        font.size = 23
        row.font = font
        row.width = 710
        row.height = 36
        row.translation = [0, i * 32]
        m.menuRows.Push(row)
    end for
    m.poster.ObserveField("loadStatus", "onPosterLoaded")
    m.video.ObserveField("position", "onPosition")
    m.video.ObserveField("state", "onVideoState")
    m.video.ObserveField("currentSubtitleTrack", "onNativeCaptionState")
    m.video.ObserveField("availableSubtitleTracks", "onNativeTracks")
    m.video.ObserveField("globalCaptionMode", "onNativeCaptionState")
    m.worker.ObserveField("ready", "onWorkerReady")
    m.worker.ObserveField("result", "onBakeResult")
    m.tick.ObserveField("fire", "onTick")
    m.worker.control = "RUN"
    m.tick.control = "start"
    m.top.SetFocus(true)
    if m.comparison then initComparison()
end sub

sub onWorkerReady()
    if not m.worker.ready then return
    m.catalog = m.worker.catalog
    m.cues = m.catalog[m.track]
    font = CreateObject("roSGNode", "Font")
    font.uri = m.catalog.fontUri
    font.size = m.options.size
    m.fallback.font = font
    underFont = CreateObject("roSGNode", "Font")
    underFont.uri = m.catalog.fontUri
    m.underlay.font = underFont
    applyStyle()
    content = CreateObject("roSGNode", "ContentNode")
    content.url = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
    content.streamFormat = "hls"
    content.title = "Big Buck Bunny"
    content.subtitleTracks = [
        { Language: "eng", Description: "English - layout stress", TrackName: m.trackUris.stress }
        { Language: "eng", Description: "English - Big Buck Bunny", TrackName: m.trackUris.bunny }
    ]
    content.subtitleConfig = { TrackName: m.trackUris[m.track] }
    m.video.content = content
    onNativeTracks()
    m.video.control = "play"
    refreshCue()
    print "SUBTITLE ready "; m.catalog.fontFamily; " cues="; m.cues.Count(); " fontReady="; m.catalog.fontReady
end sub

sub applyStyle()
    scale = m.options.picturePercent / 100.0
    pictureWidth = Int(1920 * scale)
    pictureHeight = Int(1080 * scale)
    m.picture = { x: (1920 - pictureWidth) / 2, y: (1080 - pictureHeight) / 2, width: pictureWidth, height: pictureHeight }
    m.video.translation = [m.picture.x, m.picture.y]
    m.video.width = pictureWidth
    m.video.height = pictureHeight
    m.warmComplete = false
    m.style = {
        strategy: m.strategies[m.strategyIndex]
        size: Int(m.options.size * scale + 0.5)
        spacing: m.options.spacing * scale
        lineHeight: m.options.lineHeight
        outline: m.options.outline * m.options.size / 48.0 * scale
        wrapWidth: Int(pictureWidth * m.options.wrapPercent / 100)
        align: m.alignments[m.alignIndex]
        foreground: m.colors[m.foregroundIndex]
        outlineColor: m.outlines[m.outlineIndex]
    }
    m.fallback.font.size = m.style.size
    m.fallback.color = m.style.foreground
    m.fallback.lineSpacing = m.style.size * (m.style.lineHeight / 100.0 - 1)
    m.fallback.horizAlign = m.style.align
    m.fallback.width = m.style.wrapWidth
    m.underlay.font.size = Int(m.style.size + m.style.outline * 2 + 0.5)
    grow = m.underlay.font.size / m.style.size
    m.underlay.width = Int(m.style.wrapWidth * grow)
    m.underlay.color = m.style.outlineColor
    m.underlay.lineSpacing = m.style.size * m.style.lineHeight / 100.0 - m.underlay.font.size
    m.underlay.horizAlign = m.style.align
    m.underlay.translation = [-(m.underlay.width - m.style.wrapWidth) / 2, -m.style.outline]
    m.underlay.visible = false
    applyNativeCaptions()
    clearCache()
end sub

sub applyNativeCaptions()
    native = m.style.strategy = "native"
    if native and not m.nativeActive
        m.savedCaptionMode = m.video.globalCaptionMode
        m.video.globalCaptionMode = "On"
        m.video.subtitleTrack = ""
    else if not native and m.nativeActive
        restoreCaptionMode()
    end if
    m.nativeActive = native
    m.video.suppressCaptions = not native
    onNativeTracks()
    if not native then return
    effect = "None"
    if m.nativeUniform then effect = "Uniform"
    m.video.captionStyle = {
        "Text/Font": "Sans Serif Proportional"
        "Text/Effect": effect
        "Text/Size": m.nativeSizes[m.nativeSizeIndex]
        "Text/Color": m.nativeColors[m.foregroundIndex]
        "Text/Opacity": "100%"
        "Background/Opacity": "Off"
        "Window/Opacity": "Off"
    }
    if m.video.HasField("captionRenderArea") then m.video.captionRenderArea = { mode: "auto" }
    m.caption.visible = false
    m.benchmarkPending = false
    print "SUBTITLE native style "; FormatJson(m.video.captionStyle)
end sub

sub restoreCaptionMode()
    if not m.nativeActive then return
    m.video.suppressCaptions = true
    if m.video.globalCaptionMode = "On" then m.video.globalCaptionMode = m.savedCaptionMode
    m.nativeActive = false
end sub

sub onNativeTracks()
    description = "English - layout stress"
    if m.track = "bunny" then description = "English - Big Buck Bunny"
    for each track in m.video.availableSubtitleTracks
        if track.Description = description
            if m.video.subtitleTrack <> track.TrackName then m.video.subtitleTrack = track.TrackName
            return
        end if
    end for
end sub

sub onNativeCaptionState()
    print "SUBTITLE native state "; FormatJson({ mode: m.video.globalCaptionMode, track: m.video.currentSubtitleTrack, suppressed: m.video.suppressCaptions })
    if m.catalog <> invalid then updateStats()
end sub

sub clearCache()
    m.generation++
    m.cache = {}
    m.order = []
    m.failed = {}
    m.capacityBlocked = {}
    m.cacheBytes = 0
    m.displayKey = ""
    m.pendingKey = ""
    m.poster.uri = ""
    m.poster.visible = false
    m.lastCue = -2
    m.needsCleanup = true
    refreshCue()
end sub

sub onPosition()
    position = m.video.position
    if m.seeking
        if Abs(position - m.seekTarget) > 0.5 and m.seekClock.TotalMilliseconds() < 5000 then return
        m.seeking = false
    end if
    m.position = position
    refreshCue()
end sub

sub onVideoState()
    if m.video.state = "playing" and m.paused
        m.video.control = "pause"
        return
    end if
    if m.video.state = "error"
        m.lastError = "Video error " + m.video.errorCode.ToStr() + ": " + m.video.errorMsg
        print "SUBTITLE "; m.lastError
    end if
    if m.video.state = "finished" or m.video.state = "error" or m.video.state = "stopped"
        m.caption.visible = false
    else
        refreshCue()
    end if
    updateStats()
end sub

sub onTick()
    if m.catalog = invalid then return
    if m.comparison then refreshComparison()
    if m.seeking and m.seekClock.TotalMilliseconds() >= 5000
        m.seeking = false
        m.position = m.video.position
        refreshCue()
    end if
    scheduleBake()
    if m.uiClock.TotalMilliseconds() - m.lastStatsAt >= 250 then updateStats()
end sub

function cueKey(index as integer) as string
    return m.generation.ToStr() + ":" + index.ToStr()
end function

sub refreshCue()
    if m.catalog = invalid then return
    if m.comparison then refreshComparison()
    if m.seeking
        m.caption.visible = false
        m.displayMode = "waiting for playhead after seek"
        return
    end if
    index = SubtitleActiveIndex(m.cues, m.position)
    m.active = index
    if m.style.strategy = "native"
        m.caption.visible = false
        m.displayMode = "NATIVE captions | " + m.video.globalCaptionMode
        return
    end if
    if index <> m.lastCue
        m.lastCue = index
        m.capacityBlocked = {}
        m.displayKey = ""
        m.pendingKey = ""
        m.poster.uri = ""
        m.poster.visible = false
        if index >= 0 and m.style.strategy <> "labels"
            key = cueKey(index)
            if m.cache.DoesExist(key)
                m.cacheHits++
            else
                m.cacheMisses++
            end if
        end if
        print "SUBTITLE cue="; index; " time="; m.position
    end if
    if index < 0 or m.video.state = "finished" or m.video.state = "error" or m.video.state = "stopped"
        m.caption.visible = false
        m.displayMode = "gap"
        return
    end if
    m.caption.visible = true
    if m.style.strategy = "labels"
        if m.displayKey <> cueKey(index)
            timer = CreateObject("roTimespan")
            m.fallback.text = m.cues[index].text
            m.underlay.text = m.cues[index].text
            m.fallback.visible = true
            m.underlay.visible = not m.forceFallback and m.style.outline > 0
            m.poster.visible = false
            positionCaption(invalid)
            m.labelSubmitMs = timer.TotalMilliseconds()
            m.displayKey = cueKey(index)
            m.displayMode = "LIVE Label pair"
            m.lastTiming = "Label setup " + m.labelSubmitMs.ToStr() + " ms | GPU time not exposed | no PNG"
            print "SUBTITLE live labels setup ms="; m.labelSubmitMs
        end if
        positionCaption(invalid)
        return
    end if
    m.underlay.visible = false
    key = cueKey(index)
    if m.displayKey = key and not m.forceFallback then return
    m.fallback.text = m.cues[index].text
    m.fallback.visible = true
    m.poster.visible = false
    m.displayMode = "LABEL fallback"
    if m.fallbackKey <> key
        m.fallbackKey = key
        m.fallbackStartedAt = m.uiClock.TotalMilliseconds()
        m.fallbackCount++
        print "SUBTITLE fallback "; FormatJson({ key: key, at: CreateObject("roDateTime").ToISOString("milliseconds") })
    end if
    positionCaption(invalid)
    if m.forceFallback then return
    if m.cache.DoesExist(key)
        if m.pendingKey <> key
            entry = m.cache[key]
            m.pendingKey = key
            m.poster.width = entry.width
            m.poster.height = entry.height
            m.posterStartMs = m.uiClock.TotalMilliseconds()
            m.poster.uri = entry.uri
        else if m.poster.loadStatus = "ready"
            showPoster(key)
        end if
    end if
end sub

sub positionCaption(entry as dynamic)
    scale = m.options.picturePercent / 100.0
    bottom = m.picture.y + m.picture.height - m.options.bottom * scale
    if m.controlsVisible then bottom = 950 - m.options.bottom * scale
    width = m.style.wrapWidth
    height = m.fallback.BoundingRect().height
    if entry <> invalid
        width = entry.width
        height = entry.height
    end if
    x = m.picture.x + (m.picture.width - width) / 2 + m.options.offsetX
    if m.style.align = "left" then x = m.picture.x + (m.picture.width - m.style.wrapWidth) / 2 + m.options.offsetX
    if m.style.align = "right" then x = m.picture.x + (m.picture.width + m.style.wrapWidth) / 2 - width + m.options.offsetX
    x = SubtitleClamp(x, m.picture.x, m.picture.x + m.picture.width - width)
    y = SubtitleClamp(bottom - height, m.picture.y, m.picture.y + m.picture.height - height)
    if m.comparison then y = 650 - height
    m.caption.translation = [x, y]
end sub

sub onPosterLoaded()
    if m.active < 0 then return
    key = cueKey(m.active)
    if m.pendingKey <> key or not m.cache.DoesExist(key) then return
    if m.poster.uri <> m.cache[key].uri then return
    if m.poster.loadStatus = "ready"
        m.posterLoadMs = m.uiClock.TotalMilliseconds() - m.posterStartMs
        showPoster(key)
    else if m.poster.loadStatus = "failed"
        m.lastError = "Poster decode failed; Label retained"
        m.failed[key] = true
        removeEntry(key)
        m.pendingKey = ""
    end if
end sub

sub showPoster(key as string)
    if m.forceFallback or not m.cache.DoesExist(key) then return
    m.displayKey = key
    positionCaption(m.cache[key])
    m.poster.visible = true
    m.fallback.visible = false
    m.displayMode = "BAKED outlined"
    if m.fallbackKey = key
        m.lastFallbackMs = m.uiClock.TotalMilliseconds() - m.fallbackStartedAt
        m.fallbackKey = ""
    end if
    print "SUBTITLE shown "; key
end sub

sub scheduleBake()
    if m.inFlight or m.seeking then return
    if m.style.strategy = "native"
        if m.needsCleanup then sendWork({ kind: "cleanup" })
        return
    end if
    if m.benchmarkPending
        m.benchmarkPending = false
        text = m.cues[0].text
        if m.active >= 0 then text = m.cues[m.active].text
        sendWork({ kind: "benchmark", text: text, style: m.style })
        return
    end if
    if m.style.strategy = "labels"
        if m.needsCleanup then sendWork({ kind: "cleanup" })
        return
    end if
    candidate = -1
    if m.active >= 0
        key = cueKey(m.active)
        if not m.cache.DoesExist(key) and not m.failed.DoesExist(key) then candidate = m.active
    end if
    if candidate < 0 and m.prefetch
        slots = m.cacheLimit
        if m.active >= 0 then slots--
        upcoming = 0
        for i = 0 to m.cues.Count() - 1
            if m.cues[i].startTime > m.position
                if upcoming >= slots then exit for
                upcoming++
                key = cueKey(i)
                if not m.cache.DoesExist(key) and not m.failed.DoesExist(key) and not m.capacityBlocked.DoesExist(key)
                    candidate = i
                    exit for
                end if
            end if
        end for
    end if
    if candidate < 0
        if m.needsCleanup
            sendWork({ kind: "cleanup" })
        else if m.prefetch and m.style.strategy = "glyph" and not m.warmComplete
            sendWork({ kind: "warm", style: m.style })
        end if
        return
    end if
    reason = "prefetch"
    if candidate = m.active then reason = "active"
    sendWork({ kind: "bake", key: cueKey(candidate), cueIndex: candidate, reason: reason, position: m.position, text: m.cues[candidate].text, style: m.style, delayMs: m.delayMs })
end sub

sub sendWork(request as object)
    keep = {}
    for each key in m.cache
        keep[m.cache[key].uri] = true
    end for
    m.serial++
    request.keep = keep
    request.serial = m.serial
    request.generation = m.generation
    m.needsCleanup = false
    m.inFlight = true
    m.worker.request = request
end sub

sub onBakeResult()
    result = m.worker.result
    m.inFlight = false
    if result.DoesExist("cleanup") then return
    if result.DoesExist("benchmark")
        m.comparisons = result.comparisons
        if result.error = ""
            m.glyphCount = result.glyphCount
            m.glyphBytes = result.glyphBytes
        end if
        m.lastError = result.error
        m.warmComplete = false
        updateStats()
        return
    end if
    if result.generation <> m.generation
        m.stale++
        m.needsCleanup = true
        return
    end if
    if result.DoesExist("warm")
        m.warmComplete = result.complete
        m.glyphCount = result.glyphCount
        m.glyphBytes = result.glyphBytes
        return
    end if
    m.lastBakeMs = result.bakeMs
    if result.error <> ""
        m.lastError = result.error
        m.failed[result.key] = true
        print "SUBTITLE bake error "; result.error
        return
    end if
    desired = desiredCacheKeys()
    if not desired.DoesExist(result.key)
        m.needsCleanup = true
        return
    end if
    obsolete = []
    for each key in m.order
        if not desired.DoesExist(key) and key <> m.displayKey and key <> m.pendingKey then obsolete.Push(key)
    end for
    for each key in obsolete
        removeEntry(key)
        m.evictions++
    end for
    if result.reason = "prefetch" and (m.cacheBytes + result.bytes > m.cacheBudget or m.order.Count() >= m.cacheLimit)
        m.capacityBlocked[result.key] = true
        m.needsCleanup = true
        return
    end if
    while m.order.Count() > 0 and (m.cacheBytes + result.bytes > m.cacheBudget or m.order.Count() >= m.cacheLimit)
        evictOldest()
    end while
    m.glyphCount = result.glyphCount
    m.glyphBytes = result.glyphBytes
    m.lastTiming = "Layout " + result.layoutMs.ToStr() + " | glyph " + result.glyphMs.ToStr() + " | draw " + result.drawMs.ToStr() + " | PNG " + result.pngMs.ToStr() + " ms | calls " + result.drawCalls.ToStr()
    m.lastError = ""
    m.lastMetrics = "Font ascent/descent " + result.ascent.ToStr() + "/" + result.descent.ToStr() + " px  |  " + result.lines.ToStr() + " lines  |  " + result.width.ToStr() + " x " + result.height.ToStr()
    m.cache[result.key] = result
    m.order.Push(result.key)
    m.cacheBytes += result.bytes
    m.needsCleanup = true
    refreshCue()
    updateStats()
end sub

function desiredCacheKeys() as object
    desired = {}
    slots = m.cacheLimit
    if m.active >= 0
        desired[cueKey(m.active)] = true
        slots--
    end if
    for i = 0 to m.cues.Count() - 1
        if m.cues[i].startTime > m.position
            if slots <= 0 then exit for
            desired[cueKey(i)] = true
            slots--
        end if
    end for
    return desired
end function

sub evictOldest()
    victim = ""
    for each key in m.order
        if key <> m.displayKey and key <> m.pendingKey
            victim = key
            exit for
        end if
    end for
    if victim = "" then victim = m.order[0]
    removeEntry(victim)
    m.evictions++
end sub

sub removeEntry(key as string)
    if not m.cache.DoesExist(key) then return
    m.cacheBytes -= m.cache[key].bytes
    m.cache.Delete(key)
    order = []
    for each existing in m.order
        if existing <> key then order.Push(existing)
    end for
    m.order = order
    m.needsCleanup = true
end sub

sub stepCue(direction as integer)
    if m.cues.Count() = 0 then return
    position = m.position
    if m.seeking then position = m.seekTarget
    index = SubtitleStepIndex(m.cues, position, direction)
    m.seekTarget = m.cues[index].startTime + 0.05
    m.seeking = true
    m.seekClock.Mark()
    m.video.autoplayAfterSeek = not m.paused
    m.video.seek = m.seekTarget
    refreshCue()
    print "SUBTITLE seek "; m.seekTarget
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    print "SUBTITLE key "; key
    if key = "back"
        if m.menuVisible
            m.menuVisible = false
            m.top.FindNode("menu").visible = false
            return true
        end if
        restoreCaptionMode()
        if m.comparison
            m.top.FindNode("pairCalibrate").control = "stop"
            m.pair.visible = false
        end if
        m.tick.control = "stop"
        m.worker.control = "STOP"
        m.video.control = "stop"
        return false
    end if
    if m.catalog = invalid then return true
    if m.comparison and (key = "up" or key = "info" or key = "options") then return true
    if key = "options" or key = "info" or key = "up" and not m.menuVisible
        m.menuVisible = not m.menuVisible
        m.top.FindNode("menu").visible = m.menuVisible
        updateMenu()
    else if key = "play" or key = "OK"
        if m.video.state = "finished" or m.video.state = "error"
            m.paused = false
            m.video.control = "play"
        else if m.paused
            m.paused = false
            m.video.control = "resume"
        else
            m.paused = true
            m.video.control = "pause"
        end if
    else if key = "fastforward"
        stepCue(1)
    else if key = "rewind"
        stepCue(-1)
    else if key = "replay"
        clearCache()
    else if m.menuVisible and (key = "up" or key = "down")
        direction = 1
        if key = "up" then direction = -1
        m.selected = (m.selected + direction + 21) mod 21
        updateMenu()
    else if m.menuVisible and (key = "left" or key = "right")
        direction = 1
        if key = "left" then direction = -1
        changeOption(direction)
    else if key = "left"
        stepCue(-1)
    else if key = "right"
        stepCue(1)
    else
        return false
    end if
    updateStats()
    return true
end function

sub changeOption(direction as integer)
    rerender = true
    option = m.selected - 2
    if m.style.strategy = "native" and not nativeOptionEnabled(m.selected) then return
    if m.selected = 0
        m.strategyIndex = (m.strategyIndex + direction + m.strategies.Count()) mod m.strategies.Count()
    else if m.selected = 1
        m.benchmarkPending = true
        m.comparisons = []
        rerender = false
    else if option = 0
        if m.style.strategy = "native"
            m.nativeSizeIndex = Int(SubtitleClamp(m.nativeSizeIndex + direction, 0, 2))
        else
            m.options.size = SubtitleClamp(m.options.size + direction * 2, 24, 72)
        end if
    else if option = 1
        m.options.spacing = SubtitleClamp(m.options.spacing + direction * 0.5, 0, 8)
    else if option = 2
        m.options.lineHeight = SubtitleClamp(m.options.lineHeight + direction * 4, 100, 160)
    else if option = 3
        if m.style.strategy = "native"
            m.nativeUniform = not m.nativeUniform
        else
            m.options.outline = SubtitleClamp(m.options.outline + direction * 0.5, 0, 6)
        end if
    else if option = 4
        m.options.wrapPercent = SubtitleClamp(m.options.wrapPercent + direction * 5, 40, 90)
    else if option = 5
        m.alignIndex = (m.alignIndex + direction + 3) mod 3
    else if option = 6
        m.options.bottom = SubtitleClamp(m.options.bottom + direction * 20, 20, 400)
        rerender = false
    else if option = 7
        m.options.offsetX = SubtitleClamp(m.options.offsetX + direction * 20, -300, 300)
        rerender = false
    else if option = 8
        m.foregroundIndex = (m.foregroundIndex + direction + 4) mod 4
        if m.style.strategy = "native" and m.foregroundIndex = 1 then m.foregroundIndex = (m.foregroundIndex + direction + 4) mod 4
    else if option = 9
        m.outlineIndex = (m.outlineIndex + direction + 4) mod 4
    else if option = 10
        if m.track = "stress"
            m.track = "bunny"
        else
            m.track = "stress"
        end if
        m.cues = m.catalog[m.track]
    else if option = 11
        m.prefetch = not m.prefetch
        rerender = false
    else if option = 12
        m.cacheLimit = Int(SubtitleClamp(m.cacheLimit + direction * 2, 2, 12))
    else if option = 13
        m.delayMs = Int(SubtitleClamp(m.delayMs + direction * 500, 0, 3000))
    else if option = 14
        m.forceFallback = not m.forceFallback
        m.displayKey = ""
        rerender = false
    else if option = 15
        m.controlsVisible = not m.controlsVisible
        m.top.FindNode("playbackControls").visible = m.controlsVisible
        rerender = false
    else if option = 16
        m.options.picturePercent = SubtitleClamp(m.options.picturePercent + direction * 25, 50, 100)
    else if option = 17
        clearCache()
        rerender = false
    else if option = 18
        m.options = { size: 48, spacing: 0.0, lineHeight: 112, outline: 2.5, wrapPercent: 80, bottom: 60, offsetX: 0, picturePercent: 100 }
        m.foregroundIndex = 0
        m.outlineIndex = 0
        m.alignIndex = 1
        m.nativeSizeIndex = 1
        m.nativeUniform = true
    end if
    if rerender then applyStyle()
    if m.displayKey <> "" and m.cache.DoesExist(m.displayKey)
        positionCaption(m.cache[m.displayKey])
    else
        refreshCue()
    end if
    updateMenu()
end sub

function nativeOptionEnabled(index as integer) as boolean
    return index = 0 or index = 2 or index = 5 or index = 10 or index = 12 or index = 18 or index = 20
end function

sub updateMenu()
    tracking = m.options.spacing.ToStr()
    if m.style.strategy = "line8" or m.style.strategy = "underlay" or m.style.strategy = "labels" then tracking = "native 0 in this mode"
    rows = [
        "Strategy                          " + m.strategyNames[m.strategyIndex]
        "Compare all at tracking 0  LEFT / RIGHT"
        "Font size at 1080p        " + m.options.size.ToStr()
        "Letter spacing                " + tracking
        "Line height %                " + m.options.lineHeight.ToStr()
        "Outline px at 48pt          " + m.options.outline.ToStr()
        "Wrap width %                " + m.options.wrapPercent.ToStr()
        "Alignment                      " + m.alignments[m.alignIndex]
        "Bottom margin px           " + m.options.bottom.ToStr()
        "Horizontal offset px       " + m.options.offsetX.ToStr()
        "Foreground                    " + m.colorNames[m.foregroundIndex]
        "Outline colour                " + m.outlineNames[m.outlineIndex] + " / 60%"
        "SRT track                        " + m.track
        "Continuous prefetch        " + yesNo(m.prefetch)
        "Cache entries                  " + m.cacheLimit.ToStr()
        "Bake delay ms                 " + m.delayMs.ToStr()
        "Force Label fallback       " + yesNo(m.forceFallback)
        "Playback controls           " + yesNo(m.controlsVisible)
        "Picture size %                 " + m.options.picturePercent.ToStr()
        "Clear cache                     LEFT / RIGHT"
        "Reset style                      LEFT / RIGHT"
    ]
    if m.style.strategy = "native"
        rows[1] = "Compare bitmap modes       unavailable"
        rows[2] = "Native text size                 " + m.nativeSizes[m.nativeSizeIndex]
        rows[3] = "Letter spacing                   Roku font metrics"
        rows[4] = "Line height                        Roku renderer"
        effect = "None"
        if m.nativeUniform then effect = "Uniform"
        rows[5] = "Native edge effect             " + effect
        rows[6] = "Wrapping                           Roku renderer"
        rows[7] = "Alignment                          Roku renderer"
        rows[8] = "Bottom margin                   Roku renderer"
        rows[9] = "Horizontal offset               Roku renderer"
        rows[10] = "Native foreground             " + m.nativeColors[m.foregroundIndex]
        rows[11] = "Outline width / colour        Roku renderer"
        rows[13] = "Continuous prefetch           not needed"
        rows[14] = "Bitmap cache                     not used"
        rows[15] = "Bake delay                         not used"
        rows[16] = "Label fallback                    not used"
        rows[17] = "Custom playback controls   unavailable"
        rows[19] = "Clear bitmap cache             not used"
    end if
    for i = 0 to rows.Count() - 1
        m.menuRows[i].text = rows[i]
        m.menuRows[i].color = &hFFFFFFFF
        if m.style.strategy = "native" and not nativeOptionEnabled(i) then m.menuRows[i].color = &h7C8B9AFF
    end for
    m.top.FindNode("selection").translation = [12, 54 + m.selected * 32]
end sub

function yesNo(value as boolean) as string
    if value then return "ON"
    return "OFF"
end function

sub updateStats()
    if m.catalog = invalid then return
    m.lastStatsAt = m.uiClock.TotalMilliseconds()
    text = m.video.state + "  |  playhead " + m.position.ToStr() + " s  |  cue " + (m.active + 1).ToStr() + "/" + m.cues.Count().ToStr() + "  |  " + m.track
    text += Chr(10) + m.displayMode + "  |  cache " + m.order.Count().ToStr() + "/" + m.cacheLimit.ToStr() + "  |  RGBA estimate " + Int(m.cacheBytes / 1024).ToStr() + " KB / 16384"
    text += Chr(10) + m.strategyNames[m.strategyIndex] + " | task " + yesNo(m.inFlight) + " | last bitmap " + m.lastBakeMs.ToStr() + " ms | hit/miss " + m.cacheHits.ToStr() + "/" + m.cacheMisses.ToStr()
    text += Chr(10) + m.lastTiming
    text += Chr(10) + "Glyphs " + m.glyphCount.ToStr() + " | " + Int(m.glyphBytes / 1024).ToStr() + " KB / 12288 | continuous prefetch " + yesNo(m.prefetch)
    text += Chr(10) + m.catalog.fontFamily + " registered " + yesNo(m.catalog.fontReady) + " | Poster load " + m.posterLoadMs.ToStr() + " ms | evict/stale " + m.evictions.ToStr() + "/" + m.stale.ToStr()
    text += Chr(10) + "Label fallbacks " + m.fallbackCount.ToStr() + " | last wait " + m.lastFallbackMs.ToStr() + " ms | capacity holds " + m.capacityBlocked.Count().ToStr()
    text += Chr(10) + "LAST COMPARISON, tracking 0 | first / warm mean | draw / PNG ms"
    for i = 0 to 3
        row = m.strategyNames[i] + "   run comparison in settings"
        if m.comparisons.Count() > i
            comparison = m.comparisons[i]
            row = m.strategyNames[i] + "   " + comparison.coldMs.ToStr() + " / " + comparison.warmMs.ToStr() + "   |   " + comparison.drawMs.ToStr() + " / " + comparison.pngMs.ToStr()
        end if
        text += Chr(10) + row
    end for
    if m.lastError <> ""
        text += Chr(10) + m.lastError
    else
        text += Chr(10) + m.lastMetrics
    end if
    if m.style.strategy = "native"
        effect = "None"
        if m.nativeUniform then effect = "Uniform"
        text = m.video.state + " | playhead " + m.position.ToStr() + " s | " + m.track
        text += Chr(10) + "ROKU NATIVE CAPTIONS | mode " + m.video.globalCaptionMode
        text += Chr(10) + "Native edge " + effect + " | size " + m.nativeSizes[m.nativeSizeIndex] + " | " + m.nativeColors[m.foregroundIndex]
        text += Chr(10) + "Roku sans serif proportional | custom Gotham unavailable"
        text += Chr(10) + "Native timing, wrapping and positioning | no image baking"
        text += Chr(10) + "Background/window opacity Off | edge width set by Roku"
        text += Chr(10) + "Selected " + m.video.currentSubtitleTrack
        text += Chr(10) + "Bitmap worker " + yesNo(m.inFlight) + " | cache " + m.order.Count().ToStr() + " | native cost not exposed"
        text += Chr(10) + "LEFT/RIGHT on Strategy switches native/custom rendering"
        text += Chr(10) + "Native size, edge, colour and SRT track are adjustable"
        text += Chr(10) + "Grey controls apply only to custom rendering"
        if not m.video.HasField("captionRenderArea") then text += Chr(10) + "This Roku OS requires fullscreen native captions"
        if m.lastError <> "" then text += Chr(10) + m.lastError
    end if
    if m.comparison
        text = m.video.state + " | playhead " + m.position.ToStr() + " s | cue " + (m.active + 1).ToStr() + "/" + m.cues.Count().ToStr()
        text += Chr(10) + "Gotham Medium 48px | stroke 2.5px / black 60% | tracking 0 | width 1536px"
        text += Chr(10) + "Bitmap: " + m.displayMode + " | bitmap bake " + m.lastBakeMs.ToStr() + " ms"
        text += Chr(10) + "PLAY pause | REW/FWD cue | REPLAY clear bitmap cache | BACK menu"
    end if
    lines = text.Split(Chr(10))
    for i = 0 to m.statsRows.Count() - 1
        m.statsRows[i].text = ""
        if i < lines.Count() then m.statsRows[i].text = lines[i]
    end for
end sub

sub initComparison()
    m.pair = m.top.FindNode("comparisonCaption")
    m.pairFill = m.top.FindNode("comparisonFill")
    m.pairOutline = m.top.FindNode("comparisonOutline")
    m.pairText = ""
    m.pairReady = false
    m.pairProbes = []
    for each label in [m.pairFill, m.pairOutline]
        one = m.top.CreateChild("Label")
        two = m.top.CreateChild("Label")
        for each probe in [one, two]
            probe.font = label.font
            probe.width = 1536
            probe.wrap = true
            probe.lineSpacing = 0
            probe.translation = [-4000, 0]
        end for
        one.text = "Hg"
        two.text = "Hg" + Chr(10) + "Hg"
        m.pairProbes.Push({ one: one, two: two, label: label })
    end for
    m.top.FindNode("pairCalibrate").ObserveField("fire", "calibrateComparison")
    m.top.FindNode("pairCalibrate").control = "start"
end sub

sub calibrateComparison()
    for each probe in m.pairProbes
        advance = probe.two.LocalBoundingRect().height - probe.one.LocalBoundingRect().height
        if advance <= 0
            m.top.FindNode("pairCalibrate").control = "start"
            return
        end if
        probe.label.lineSpacing = 53.76 - advance
        m.top.RemoveChild(probe.one)
        m.top.RemoveChild(probe.two)
    end for
    m.pairProbes = []
    m.pairReady = true
    print "COMPARISON font pair ready"
end sub

sub refreshComparison()
    index = SubtitleActiveIndex(m.cues, m.position)
    visible = m.pairReady and not m.seeking and index >= 0
    if m.video.state = "finished" or m.video.state = "error" or m.video.state = "stopped" then visible = false
    m.pair.visible = visible
    if not visible then return
    text = m.cues[index].text
    if text <> m.pairText
        m.pairFill.text = text
        m.pairOutline.text = text
        m.pairText = text
        print "COMPARISON two-label cue="; index
    end if
    m.pair.translation = [192, 1020 - m.pairFill.LocalBoundingRect().height]
end sub
