' One input schedule, one native application observer and one clock for all builds.
sub init()
    m.top.backgroundURI = ""
    m.top.backgroundColor = "0x101820ff"
    m.top.setFocus(true)
    m.clock = CreateObject("roTimespan")
    m.trace = CreateObject("roPerfetto")
    m.memory = CreateObject("roAppMemoryMonitor")
    m.plan = parseJson(readAsciiFile("pkg:/plan.json"))
    m.caption = m.top.findNode("caption")
    m.timer = m.top.findNode("advance")
    m.timer.observeField("fire", "advance")
    m.cursor = 0
    m.fires = 0
    m.callbacks = 0
    m.active = ""
    m.results = {keys: [], samples: [], probes: [], memory: [], checks: [], labels: []}
    attachDriver(m.top.findNode("viewport"))
    m.driver.observeField("applied", "onApplied")
    snapshot("before")
    dispatch()
end sub

sub snapshot(phase)
    m.results.memory.push({phase: phase, us: m.clock.totalMicroseconds(), fires: m.fires, applied: m.callbacks, available: m.memory.getChannelAvailableMemory(), limit: m.memory.getChannelMemoryLimit()})
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    m.trace.instantEvent("spike.key", {key: key, press: press})
    m.results.keys.push({key: key, press: press, us: m.clock.totalMicroseconds(), cursor: m.cursor})
    if not press
        if key = m.active then stopScroll()
        return true
    end if
    if m.cursor = m.plan.count()
        if key = "options"
            snapshot("after")
            print "SPIKE_RESULT " + formatJson(m.results)
        end if
        return true
    end if
    phase = m.plan[m.cursor].phase
    if key = "OK" and phase = "change" then snapshot("idle")
    if (key = "OK" and (phase = "change" or phase = "clear" or phase = "switch")) or (key = "play" and (phase = "remove" or phase = "dispose"))
        dispatch()
    else if m.active = "" and ((key = "down" and phase = "vertical") or (key = "right" and phase = "horizontal"))
        m.active = key
        m.timer.duration = 0.016
        if key = "down" then m.timer.duration = 0.064
        m.timer.control = "start"
        dispatch()
    end if
    return true
end function

sub stopScroll()
    m.timer.control = "stop"
    m.active = ""
end sub

sub advance()
    m.fires++
    if m.active <> "" then dispatch()
end sub

sub dispatch()
    m.cursor++
    if m.active <> "" and m.plan[m.cursor].phase <> m.plan[m.cursor - 1].phase then stopScroll()
    m.results.samples.push({seq: m.cursor, pending: m.cursor - m.callbacks, dispatch: m.clock.totalMicroseconds()})
    m.trace.instantEvent("spike.dispatch", {seq: m.cursor})
    m.driver.command = m.cursor
end sub

sub onTitle(e)
    m.results.probes.push({text: e.getData(), us: m.clock.totalMicroseconds()})
end sub

sub onApplied(e)
    elapsed = m.clock.totalMicroseconds()
    parts = e.getData().split("|")
    seq = parts[0].toInt()
    m.trace.instantEvent("spike.apply", {seq: seq})
    record = m.results.samples[seq - 1]
    m.callbacks++
    record.ordinal = m.callbacks
    record.applied = elapsed
    record.work = parts[1].toInt()
    record.transactions = parts[2].toInt()
    record.writes = parts[3].toInt()
    record.singles = parts[4].toInt()
    record.groups = parts[5].toInt()
    if parts.count() = 8
        record.decodeapply = parts[6].toInt()
        record.payloadchars = parts[7].toInt()
    end if
    frame = m.plan[seq - 1]
    phase = frame.phase
    caption = m.name + "    /    " + phase + "    /    row " + frame.focus[0].toStr() + "    item " + frame.focus[1].toStr()
    if phase = "clear" or phase = "dispose" then caption = m.name + "    /    " + phase
    if caption <> m.caption.text then m.caption.text = caption
    if frame.checkpoint <> invalid
        node = m.driver
        y = 0
        for each index in frame.checkpoint.route
            node = node.getChild(index)
            y = y + node.translation[1]
        end for
        if m.held = invalid then m.held = node
        m.results.labels.push({seq: seq, text: node.text, y: y, same: node.isSameNode(m.held)})
    end if
    if phase = "mount"
        m.probe = m.driver.getChild(1)
        m.probe.observeField("text", "onTitle")
        m.results.probes.push({text: m.probe.text, children: m.driver.getChildCount()})
        snapshot("mounted")
        print "SPIKE_READY"
    else if phase = "change"
        m.results.probes.push({text: m.probe.text, same: m.probe.isSameNode(m.driver.getChild(1))})
    else if phase = "remove"
        m.results.probes.push({children: m.driver.getChildCount(), detached: m.probe.getParent() = invalid})
        m.probe.unobserveField("text")
        m.probe = invalid
    else if phase = "clear" or phase = "dispose"
        m.held = invalid
        m.results.checks.push({phase: phase, children: m.driver.getChildCount()})
        snapshot(phase)
    else if phase = "vertical" or phase = "horizontal"
        if m.plan[seq].phase <> phase
            snapshot(phase)
            print "SPIKE_END_" + phase
        end if
    end if
end sub
