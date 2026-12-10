sub init()
  m.top.backgroundColor = "0x10243AFF"
  m.styles = ParseJson(ReadAsciiFile("pkg:/effects.json"))
  m.mode = 0
  title = m.top.createChild("Label")
  title.text = "Native BrightScript Effect parity"
  title.translation = [120,80]
  title.width = 1700
  title.height = 70
  title.font = "font:LargeBoldSystemFont"
  m.status = m.top.createChild("Label")
  m.status.translation = [120,160]
  m.status.width = 1700
  m.status.height = 60
  m.poster = sample("Poster", [120,270], [300,170], "rigRounded")
  sample("Rectangle", [530,270], [300,170], "rigAsymmetric")
  sample("Rectangle", [940,270], [300,170], "rigPill")
  sample("Rectangle", [1350,270], [170,170], "rigCircle")
  for i = 0 to 3
    sample("Poster", [120+i*410,570], [300,170], "rigRounded")
  end for
  help = m.top.createChild("Label")
  help.text = "OK: rounded / asymmetric / clear. Down: replace image URI. Direct OS reference, no Hosanna."
  help.translation = [120,900]
  help.width = 1700
  help.height = 120
  help.wrap = true
  m.top.setFocus(true)
end sub

function sample(kind, position, size, styleKey)
  node = m.top.createChild(kind)
  node.translation = position
  node.width = size[0]
  node.height = size[1]
  if kind = "Rectangle" then node.color = "0x00C8FFFF"
  if node.hasField("effect")
    effect = CreateObject("roSGNode", "Effect")
    effect.setFields(m.styles[styleKey])
    node.effect = effect
    m.status.text = "Effect.supported=" + effect.supported.toStr() + " | radii TL/TR/BR/BL probe"
    print "EFFECT_PARITY "; kind; " "; styleKey; " supported="; effect.supported; " radii="; FormatJson(effect.borderRadius)
  else
    m.status.text = "Effect unavailable on this OS; ordinary content remains visible"
  end if
  if kind = "Poster"
    if node.hasField("shaderCompatible") then node.shaderCompatible = true
    node.loadDisplayMode = "scaleToFill"
    node.uri = "pkg:/images/paris.jpg"
  end if
  return node
end function

function onKeyEvent(key, press) as boolean
  if not press then return false
  if key = "OK" and m.poster.hasField("effect")
    m.mode = (m.mode + 1) mod 3
    if m.mode = 2
      m.poster.effect = invalid
      m.status.text = "Effect removed"
    else
      effect = CreateObject("roSGNode", "Effect")
      if m.mode = 0 then style = "rigRounded" else style = "rigAsymmetric"
      effect.setFields(m.styles[style])
      m.poster.effect = effect
      m.status.text = style
    end if
    return true
  end if
  if key = "down"
    m.poster.uri = ""
    m.poster.uri = "pkg:/images/paris.jpg"
    m.status.text = "URI rebound with shaderCompatible=true"
    return true
  end if
  return false
end function
