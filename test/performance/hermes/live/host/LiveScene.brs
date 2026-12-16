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
