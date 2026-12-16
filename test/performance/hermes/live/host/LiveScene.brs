sub init()
    m.top.backgroundURI = ""
    m.top.backgroundColor = "0x0C1728FF"
    m.top.setFocus(true)
    m.clock = CreateObject("roTimespan")
    m.trace = CreateObject("roPerfetto")
    m.memory = CreateObject("roAppMemoryMonitor")
    m.keys = { up: 1, right: 2, down: 3, left: 4, ok: 5, play: 6 }
    m.input = 0
    m.ready = false
    m.disposed = false
    m.results = { samples: [], keys: [], checks: [] }
    m.seen = []
    m.mode = ""
    startLive()
    print "LIVE_START "; m.mode
end sub

function onKeyEvent(key as string, pressed as boolean) as boolean
    if key = "back"
        if pressed
            stopLive()
            print "LIVE_SHUTDOWN"
        end if
        return false
    end if
    if key = "options"
        if pressed then checkpoint()
        return true
    end if
    number = m.keys[key]
    if number = invalid then return false
    if key = "play" and pressed then m.seen = []
    m.input++
    m.results.keys.push({id:m.input, at:m.clock.totalMicroseconds(), key:key, pressed:pressed})
    m.trace.instantEvent("live.key", {seq:m.input})
    code = m.input * 100 + number * 2
    if pressed then code++
    sendInput(key, pressed, code)
    return true
end function

sub recordFrame(sample)
    at = m.clock.totalMicroseconds()
    parts = sample.split("|")
    m.trace.instantEvent("live.apply", {seq: parts[0].toInt()})
    if m.results.samples.count() < 2400 then m.results.samples.push([at, sample])
    if not m.ready and parts[5] = "1" and parts[2] <> "-1"
        m.ready = true
        print "LIVE_READY "; sample
    end if
    if parts[2] = "-1" and m.ready and m.input > 0
        if not m.disposed then print "LIVE_DISPOSED "; sample
        m.disposed = true
    end if
end sub

sub checkpoint()
    state = { at: m.clock.totalMicroseconds(), frames: m.results.samples.count(), available: m.memory.getChannelAvailableMemory(), limit: m.memory.getChannelMemoryLimit(), title: "", selection: "", cards: [], reused: 0, reparented: 0 }
    walkTree(m.anchor, 0, 0, state)
    m.results.checks.push(state)
    print "LIVE_CHECK "; formatJson(state)
    if m.disposed = true then print "LIVE_RESULT "; formatJson(m.results)
end sub

sub walkTree(node, x, y, state)
    if not node.hasField("translation") then return
    if not node.visible or node.opacity = 0 then return
    point = node.translation
    x = x + point[0]
    y = y + point[1]
    if node.subtype() = "Label"
        if node.text = "THE NIGHT SKY"
            state.title = node.text
        else if node.id = "title"
            parent = node.getParent()
            code = invalid
            bg = invalid
            for each sibling in parent.getChildren(-1, 0)
                if sibling.id = "code" then code = sibling
                if sibling.id = "background" then bg = sibling
            end for
            if code <> invalid and bg <> invalid
                if x > -230 and x < 1920 and y >= 126 and y < 1026 then state.cards.push([node.text, code.text, x, y, bg.color])
                found = false
                for each prior in m.seen
                    if prior.label.isSameNode(node)
                        found = true
                        if prior.code <> code.text then state.reused++
                        if not prior.parent.isSameNode(parent) then state.reparented++
                    end if
                end for
                if not found then m.seen.push({label:node, parent:parent, code:code.text})
            end if
        else if left(node.text, 8) = "Selected"
            state.selection = node.text
        end if
    end if
    for each child in node.getChildren(-1, 0)
        walkTree(child, x, y, state)
    end for
end sub
