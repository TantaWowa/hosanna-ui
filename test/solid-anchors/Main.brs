' Diagnostic host for the two single-screen examples. Leave Roku's scenes intact.
sub Main(launchArgs as object)
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    inputObject = CreateObject("roInput")
    inputObject.setMessagePort(port)
    scene = screen.createScene("BaseAppScene")
    screen.show()
    scene.signalBeacon("AppLaunchComplete")
    buttons = []
    for each id in ["button1", "button2", "button3", "button4"]
        button = scene.findNode(id)
        if button <> invalid
            button.observeField("onClick", port)
            buttons.push(button)
        end if
    end for
    handleLaunch(launchArgs, buttons)
    while true
        msg = wait(0, port)
        if type(msg) = "roSGScreenEvent"
            if msg.isScreenClosed() then return
        else if type(msg) = "roSGNodeEvent"
            logCounts(buttons, msg.getRoSGNode().id)
        else if type(msg) = "roInputEvent"
            if msg.isInput() then handleLaunch(msg.getInfo(), buttons)
        end if
    end while
end sub

' Both examples have a single screen. An input may target one button by id.
sub handleLaunch(args as object, buttons as object)
    if args.contentId <> invalid
        for each button in buttons
            if button.id = args.contentId
                button.setFocus(true)
                exit for
            end if
        end for
    end if
    logCounts(buttons, "input")
end sub

sub logCounts(buttons as object, source as string)
    counts = []
    for each button in buttons
        counts.push(button.onClick)
    end for
    print "[anchor] "; source; " "; FormatJson(counts)
end sub
