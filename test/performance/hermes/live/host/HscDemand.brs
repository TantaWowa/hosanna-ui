' Experimental front-end clock only. This host has one initial file request
' and one animated collection. A general app needs event sources for all work.
sub startLive()
    m.mode = "hsc"
    m.anchor = m.top
    m.app = liveStart()
    m.frame = 0
    m.held = false
    m.quiet = 0
    m.liveMoving = false
    m.lastMs = m.clock.totalMilliseconds()
    m.timer = m.top.createChild("Timer")
    m.timer.duration = 1 / 60
    m.timer.repeat = true
    m.timer.observeField("fire", "advanceLive")
    m.timer.control = "start"
end sub

sub sendInput(key, pressed, code)
    wasMoving = m.liveMoving
    m.held = pressed
    m.quiet = 0
    if key = "play"
        if pressed then m.app.closeScreen()
    else if m.app.screen <> invalid
        adapter = GetGlobalAA().HS_RokuGlobalInputManager
        ' The clock may still show the last frame from before a long idle.
        m.app.systemService._tick(0)
        adapter.onKeyEvent(key, pressed)
    end if
    advanceLive()
    ' A release starts the row after the timers ran. Configure that row now
    ' so the next display interval can already translate the cells.
    if not pressed and not wasMoving and m.liveMoving
        advanceLive()
    end if
    if m.app.screen <> invalid and m.timer.control <> "start"
        m.timer.control = "start"
    end if
end sub

sub advanceLive()
    started = m.clock.totalMicroseconds()
    nowMs = m.clock.totalMilliseconds()
    m.app.advance(nowMs - m.lastMs)
    m.lastMs = nowMs
    work = m.clock.totalMicroseconds() - started
    row = -1
    item = -1
    moving = 0
    loaded = 0
    focused = 0
    if m.app.screen <> invalid
        cv = m.app.screen.collection()
        if cv <> invalid
            row = cv.focusedIndices[0]
            item = cv.focusedIndices[1]
            if cv.isAnimating then moving = 1
            if cv.isFocused then focused = 1
        end if
        if m.app.loaded then loaded = 1
    end if
    m.liveMoving = moving = 1
    if loaded = 0 or m.held or m.liveMoving
        m.quiet = 0
    else
        m.quiet++
    end if
    if m.quiet >= 2 or m.app.screen = invalid then m.timer.control = "stop"
    m.frame++
    recordFrame(m.frame.toStr() + "|" + m.input.toStr() + "|" + row.toStr() + "|" + item.toStr() + "|" + moving.toStr() + "|" + loaded.toStr() + "|" + work.toStr() + "|0|0|0|0|0|" + focused.toStr() + "|0")
end sub

sub stopLive()
    m.timer.control = "stop"
    m.timer.unobserveField("fire")
end sub
