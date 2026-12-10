sub Main(args as dynamic)
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.SetMessagePort(port)
    scene = screen.CreateScene("SubtitleLauncher")
    renderer = "menu"
    if args <> invalid and args.renderer <> invalid then renderer = args.renderer
    fs = CreateObject("roFileSystem")
    scene.startup = {
        renderer: renderer
        fontsReady: fs.Exists("pkg:/fonts/GothamCaptionRegular.otf") and fs.Exists("pkg:/fonts/GothamCaptionExpanded.otf")
        stress: SubtitleParseSrt(ReadAsciiFile("pkg:/subtitles/layout-stress.srt"))
        bunny: SubtitleParseSrt(ReadAsciiFile("pkg:/subtitles/big-buck-bunny.srt"))
    }
    screen.Show()
    while true
        event = Wait(0, port)
        if Type(event) = "roSGScreenEvent"
            if event.IsScreenClosed() then return
        end if
    end while
end sub
