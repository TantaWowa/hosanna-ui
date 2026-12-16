sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    screen.createScene("ReplayScene")
    screen.show()
    while true
        event = wait(0, port)
        if type(event) = "roSGScreenEvent" and event.isScreenClosed() then return
    end while
end sub
