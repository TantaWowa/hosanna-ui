sub init()
    m.status = m.top.findNode("status")
    m.library = m.top.findNode("StarterComponents")
    m.deadline = m.top.findNode("deadline")
    m.deadline.observeField("fire", "onTimeout")
    m.deadline.control = "start"
    m.library.observeField("loadStatus", "onLibraryStatus")
    m.library.uri = "__LIBRARY_URL__"
end sub

sub onTimeout()
    report(false, "library did not load within 30 seconds")
end sub

sub onLibraryStatus()
    status = m.library.loadStatus
    if status = "failed"
        report(false, "library load failed")
        return
    end if
    if status <> "ready" then return
    first = CreateObject("roSGNode", "StarterComponents:StarterCounter")
    second = CreateObject("roSGNode", "StarterComponents:StarterCounter")
    if first = invalid or second = invalid
        report(false, "namespaced node creation failed")
        return
    end if
    ok = first.value = 0 and second.value = 0
    one = first.callFunc("increment")
    two = first.callFunc("increment")
    ok = ok and one = 1 and two = 2 and first.value = 2 and second.value = 0
    first.callFunc("reset")
    ok = ok and first.value = 0
    report(ok, "public fields, methods, reset and independent instances")
end sub

sub report(ok as boolean, detail as string)
    m.deadline.control = "stop"
    if ok
        m.status.text = "PASS: " + detail
        print "STARTER_COMPONENT_LIBRARY PASS: "; detail
    else
        m.status.text = "FAIL: " + detail
        print "STARTER_COMPONENT_LIBRARY FAIL: "; detail
    end if
end sub
