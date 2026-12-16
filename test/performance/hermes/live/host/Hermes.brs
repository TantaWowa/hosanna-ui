sub startLive()
    m.mode = "hermes"
    m.anchor = m.top.createChild("LiveHosanna")
    attachTaskBridge(m.anchor)
    m.anchor.observeField("applied", "onApplied")
    m.anchor.input = 1
end sub

sub onApplied(e)
    recordFrame(e.getData())
end sub

sub sendInput(key, pressed, code)
    m.anchor.input = code
end sub

sub stopLive()
    releaseTaskBridge()
    m.anchor.unobserveField("applied")
    m.top.removeChild(m.anchor)
end sub
