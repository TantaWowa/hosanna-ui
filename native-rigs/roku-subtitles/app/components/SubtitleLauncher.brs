sub init()
    m.index = 0
    m.renderers = ["original", "font-pair", "comparison"]
    m.names = ["Bitmap", "Two labels", "Comparison"]
    m.top.SetFocus(true)
    showChoices()
end sub

sub showChoices()
    text = ""
    for i = 0 to 2
        prefix = "    "
        if i = m.index then prefix = ">  "
        text += prefix + m.names[i] + Chr(10) + Chr(10)
    end for
    m.top.FindNode("choices").text = text
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if m.screen <> invalid
        if key <> "back" then return false
        m.top.FindNode("screenSlot").RemoveChild(m.screen)
        m.screen = invalid
        m.index = 0
        m.top.FindNode("menu").visible = true
        m.top.SetFocus(true)
        showChoices()
        return true
    end if
    if key = "up"
        m.index = (m.index + 2) mod 3
    else if key = "down"
        m.index = (m.index + 1) mod 3
    else if key = "OK"
        openRenderer(m.renderers[m.index])
    else
        return false
    end if
    showChoices()
    return true
end function

sub onStartup()
    if m.top.startup.renderer <> "menu" then openRenderer(m.top.startup.renderer)
end sub

sub openRenderer(renderer as string)
    name = ""
    if renderer = "original" then name = "SubtitleRig"
    if renderer = "font-pair" then name = "FontPairSubtitleRig"
    if renderer = "comparison" then name = "ComparisonSubtitleRig"
    if name = "" then return
    if renderer <> "original" and not m.top.startup.fontsReady
        m.top.FindNode("choices").text = "Generate the Gotham font pair before using Two labels or Comparison."
        return
    end if
    m.top.FindNode("menu").visible = false
    m.screen = m.top.FindNode("screenSlot").CreateChild(name)
    if renderer = "font-pair" then m.screen.startup = m.top.startup
    m.screen.SetFocus(true)
    print "SUBTITLE opened "; renderer
end sub
