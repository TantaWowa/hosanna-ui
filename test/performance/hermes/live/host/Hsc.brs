sub startLive()
    m.mode = "hsc"
    m.anchor = m.top
    m.app = liveStart()
    m.frame = 0
    m.timer = m.top.createChild("Timer")
    m.timer.duration = 1 / 60
    m.timer.repeat = true
    m.timer.observeField("fire", "advanceLive")
    m.timer.control = "start"
end sub

sub sendInput(key, pressed, code)
    if key = "play"
        if pressed then m.app.closeScreen()
    else if m.app.screen <> invalid
        adapter = GetGlobalAA().HS_RokuGlobalInputManager
        adapter.onKeyEvent(key, pressed)
    end if
end sub

sub advanceLive()
    started = m.clock.totalMicroseconds()
    m.app.advance(17)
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
    m.frame++
    recordFrame(m.frame.toStr() + "|" + m.input.toStr() + "|" + row.toStr() + "|" + item.toStr() + "|" + moving.toStr() + "|" + loaded.toStr() + "|" + work.toStr() + "|0|0|0|0|0|" + focused.toStr() + "|0")
end sub

sub stopLive()
    m.timer.control = "stop"
    m.timer.unobserveField("fire")
end sub
