' Device proof host. The Scene and its existing BrightScript come from the input app.
sub Main(launchArgs as object)
    print "[solid] main"
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    inputObject = CreateObject("roInput")
    inputObject.setMessagePort(port)
    print "[solid] create __SCENE__"
    scene = screen.createScene("__SCENE__")
    if scene = invalid then return
    screen.show()
    if scene.hasField("exitApp") then scene.observeField("exitApp", port)
    globalNode = screen.getGlobalNode()
    if not globalNode.hasField("hsLaunchArgs") then globalNode.addField("hsLaunchArgs", "assocarray", false)
    handleLaunch(launchArgs, scene, globalNode)
    print "[solid] mounted "; scene.subtype()
    scene.signalBeacon("AppLaunchComplete")
    while true
        msg = wait(0, port)
        if type(msg) = "roSGScreenEvent"
            if msg.isScreenClosed() then return
        else if type(msg) = "roSGNodeEvent"
            if msg.getField() = "exitApp" and msg.getData() = true then return
        else if type(msg) = "roInputEvent"
            if msg.isInput() then handleLaunch(msg.getInfo(), scene, globalNode)
        end if
    end while
end sub

' Media links belong to useInput. Non-media inputs can target a sample button by node id.
sub handleLaunch(args as object, scene as object, globalNode as object)
    globalNode.hsLaunchArgs = args
    if args.contentId <> invalid and args.mediaType = invalid
        target = scene.findNode(args.contentId)
        if target <> invalid then target.setFocus(true)
    end if
end sub
