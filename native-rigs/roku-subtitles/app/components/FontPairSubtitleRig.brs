sub init()
    m.video = m.top.FindNode("video")
    m.caption = m.top.FindNode("caption")
    m.fill = m.top.FindNode("fill")
    m.outline = m.top.FindNode("outline")
    m.stats = m.top.FindNode("stats")
    m.ready = false
    m.paused = false
    m.seeking = false
    m.enabled = true
    m.track = "stress"
    m.position = 0.0
    m.active = -2
    m.submitMs = 0
    m.measuring = false
    m.layoutPending = false
    m.seekClock = CreateObject("roTimespan")
    m.top.SetFocus(true)
end sub

sub onStartup()
    m.catalog = m.top.startup
    m.cues = m.catalog[m.track]
    if not m.catalog.fontsReady
        m.stats.text = "Generate the local Gotham font pair before deployment:" + Chr(10) + "python3 native-rigs/roku-subtitles/generate-stroke-fonts.py --source /path/to/Gotham-Medium.otf"
        return
    end if
    if m.video.HasField("seekMode") then m.video.seekMode = "accurate"
    m.video.ObserveField("position", "onPosition")
    m.video.ObserveField("state", "onVideoState")
    m.top.FindNode("tick").ObserveField("fire", "onTick")
    m.top.FindNode("measure").ObserveField("fire", "onMeasure")
    ' Native lineSpacing adds to the font's line advance. Measure once per font.
    m.probes = []
    for each font in [m.fill.font, m.outline.font]
        one = m.top.CreateChild("Label")
        two = m.top.CreateChild("Label")
        for each label in [one, two]
            label.font = font
            label.width = 1536
            label.wrap = true
            label.lineSpacing = 0
            label.translation = [-4000, 0]
        end for
        one.text = "Hg"
        two.text = "Hg" + Chr(10) + "Hg"
        m.probes.Push({ one: one, two: two })
    end for
    m.top.FindNode("calibrate").ObserveField("fire", "onCalibrate")
    m.top.FindNode("calibrate").control = "start"
end sub

sub onCalibrate()
    labels = [m.fill, m.outline]
    advances = []
    for i = 0 to 1
        probe = m.probes[i]
        advance = probe.two.LocalBoundingRect().height - probe.one.LocalBoundingRect().height
        if advance <= 0
            m.stats.text = "Font layout unavailable; cannot calibrate the caption line height."
            return
        end if
        labels[i].lineSpacing = 53.76 - advance
        probe.two.lineSpacing = labels[i].lineSpacing
        advances.Push(advance)
    end for
    print "FONT_PAIR calibration "; FormatJson({ nativeAdvances: advances, targetAdvance: 53.76, fillSpacing: m.fill.lineSpacing, outlineSpacing: m.outline.lineSpacing })
    timer = m.top.FindNode("calibrate")
    timer.UnobserveField("fire")
    timer.ObserveField("fire", "onVerifyCalibration")
    timer.control = "start"
end sub

sub onVerifyCalibration()
    for each probe in m.probes
        measured = probe.two.LocalBoundingRect().height - probe.one.LocalBoundingRect().height
        if Abs(measured - 53.76) > 0.05
            m.stats.text = "Caption line-height calibration failed: " + measured.ToStr()
            return
        end if
        m.top.RemoveChild(probe.one)
        m.top.RemoveChild(probe.two)
    end for
    m.probes = []
    print "FONT_PAIR verified line advance 53.76 for both fonts"
    m.ready = true
    content = CreateObject("roSGNode", "ContentNode")
    content.url = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
    content.streamFormat = "hls"
    content.title = "Big Buck Bunny"
    m.video.content = content
    m.video.control = "play"
    m.top.FindNode("tick").control = "start"
    updateStats()
end sub

sub onPosition()
    if m.seeking
        if Abs(m.video.position - m.seekTarget) > 0.5 and m.seekClock.TotalMilliseconds() < 5000 then return
        m.seeking = false
    end if
    m.position = m.video.position
    if not m.measuring then refreshCue()
end sub

sub onVideoState()
    if m.video.state = "playing" and m.paused then m.video.control = "pause"
    if m.video.state = "error" then print "FONT_PAIR video error "; m.video.errorCode; " "; m.video.errorMsg
    if m.video.state = "finished" or m.video.state = "error" or m.video.state = "stopped"
        m.caption.visible = false
        m.active = -2
        m.measuring = false
        m.top.FindNode("measure").control = "stop"
    end if
    if m.ready then updateStats()
end sub

sub onTick()
    if m.seeking and m.seekClock.TotalMilliseconds() >= 5000
        m.seeking = false
        m.position = m.video.position
        refreshCue()
    end if
    if m.layoutPending
        ' Auto-height preserves descenders and stroke. Both fonts keep identical metrics.
        m.caption.translation = [192, 1020 - m.fill.LocalBoundingRect().height]
        m.layoutPending = false
    end if
end sub

sub refreshCue()
    if not m.ready or m.seeking then return
    if m.video.state = "finished" or m.video.state = "error" or m.video.state = "stopped" then return
    index = SubtitleActiveIndex(m.cues, m.position)
    if index = m.active then return
    m.active = index
    if index < 0
        m.caption.visible = false
    else if m.enabled
        submitCaption(m.cues[index].text, "cue")
    end if
    updateStats()
end sub

sub submitCaption(text as string, reason as string)
    started = CreateObject("roDateTime").ToISOString("milliseconds")
    clock = CreateObject("roTimespan")
    m.outline.text = text
    m.fill.text = text
    m.caption.translation = [192, 1020 - m.fill.LocalBoundingRect().height]
    m.caption.visible = m.enabled
    m.layoutPending = true
    m.submitMs = clock.TotalMilliseconds()
    print "FONT_PAIR submit "; FormatJson({ reason: reason, cue: m.active, track: m.track, chars: Len(text), submitMs: m.submitMs, startedAt: started, endedAt: CreateObject("roDateTime").ToISOString("milliseconds") })
end sub

sub stepCue(direction as integer)
    if m.measuring or m.cues.Count() = 0 then return
    position = m.position
    if m.seeking then position = m.seekTarget
    index = SubtitleStepIndex(m.cues, position, direction)
    m.seekTarget = m.cues[index].startTime + 0.05
    m.seeking = true
    m.active = -2
    m.seekClock.Mark()
    m.caption.visible = false
    m.video.autoPlayAfterSeek = not m.paused
    m.video.seek = m.seekTarget
end sub

sub startMeasurement()
    if m.measuring or m.active < 0 or m.seeking or not m.enabled then return
    m.paused = true
    m.video.control = "pause"
    m.measuring = true
    m.measureIndex = 0
    m.measureValues = []
    m.measureText = m.cues[m.active].text
    ' Clear for a separate frame before each assignment; same-text writes may be no-ops.
    m.fill.text = ""
    m.outline.text = ""
    m.measureClear = true
    print "FONT_PAIR benchmark-start "; FormatJson({ cue: m.active, track: m.track, at: CreateObject("roDateTime").ToISOString("milliseconds"), samples: 4 })
    m.top.FindNode("measure").control = "start"
end sub

sub onMeasure()
    if m.measureClear
        submitCaption(m.measureText, "benchmark")
        m.measureValues.Push(m.submitMs)
        m.measureIndex++
        m.measureClear = false
        if m.measureIndex = 4
            m.top.FindNode("measure").control = "stop"
            m.measuring = false
            print "FONT_PAIR benchmark-result "; FormatJson({ samplesMs: m.measureValues, firstMs: m.measureValues[0], warmMeanMs: (m.measureValues[1] + m.measureValues[2] + m.measureValues[3]) / 3.0, at: CreateObject("roDateTime").ToISOString("milliseconds"), note: "SceneGraph submission only; excludes deferred render/GPU work" })
            refreshCue()
        end if
    else
        m.fill.text = ""
        m.outline.text = ""
        m.measureClear = true
    end if
    updateStats()
end sub

sub updateStats()
    state = "ON"
    if not m.enabled then state = "OFF (no caption updates)"
    m.stats.text = m.video.state + " | " + m.track + " | cue " + (m.active + 1).ToStr() + "/" + m.cues.Count().ToStr() + " | captions " + state + Chr(10)
    m.stats.text += "Gotham Medium 48 px | 2.5 px outside / black 60% | #DCDCDC | zero tracking" + Chr(10)
    m.stats.text += "1536 px centered | 53.76 px line advance | 60 px bottom margin" + Chr(10)
    m.stats.text += "Two native Labels | no Task, bitmap, PNG, Poster or caption cache" + Chr(10)
    m.stats.text += "Last submit: " + m.submitMs.ToStr() + " ms (1 ms resolution; deferred render / GPU excluded)"
    if m.measuring then m.stats.text += " | measuring " + m.measureIndex.ToStr() + "/4"
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if key = "back"
        m.top.FindNode("calibrate").control = "stop"
        m.video.control = "stop"
        m.top.FindNode("tick").control = "stop"
        m.top.FindNode("measure").control = "stop"
        return false
    end if
    if not m.ready then return true
    if key = "info" or key = "options"
        m.top.FindNode("hud").visible = not m.top.FindNode("hud").visible
    else if m.measuring
        return true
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
    else if key = "left" or key = "rewind"
        stepCue(-1)
    else if key = "right" or key = "fastforward"
        stepCue(1)
    else if key = "up"
        if m.track = "stress"
            m.track = "bunny"
        else
            m.track = "stress"
        end if
        m.cues = m.catalog[m.track]
        m.active = -2
        refreshCue()
    else if key = "down"
        m.enabled = not m.enabled
        m.caption.visible = false
        m.active = -2
        refreshCue()
        print "FONT_PAIR enabled "; m.enabled; " at="; CreateObject("roDateTime").ToISOString("milliseconds")
    else if key = "replay"
        startMeasurement()
    else
        return false
    end if
    updateStats()
    return true
end function
