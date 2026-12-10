sub init()
  m.fixture = ParseJson(ReadAsciiFile("pkg:/recipes.json"))
  m.index = 0
  m.midpoint = false
  m.background = m.top.createChild("Rectangle")
  m.background.width = 1920
  m.background.height = 1080
  m.background.color = "#394658"
  m.title = label([120,80],1700,70)
  m.classification = label([120,170],1700,50)
  m.referenceTitle = label([140,270],740,50)
  m.referenceTitle.text = "Generated/reference"
  m.candidateTitle = label([1060,270],740,50)
  m.candidateTitle.text = "Native Effect candidate"
  m.notes = label([120,810],1680,110)
  m.notes.wrap = true
  m.help = label([120,960],1680,70)
  m.help.text = "Left/Right: case. OK: stationary Shorts viewport midpoint. Native BrightScript reference."
  m.reference = m.top.createChild("Group")
  m.reference.translation = [140,350]
  m.candidate = m.top.createChild("Group")
  m.candidate.translation = [1060,350]
  showCase()
  m.top.setFocus(true)
end sub

function label(position, width, height)
  node = m.top.createChild("Label")
  node.translation = position
  node.width = width
  node.height = height
  return node
end function

sub showCase()
  item = m.fixture.cases[m.index]
  m.title.text = (m.index + 1).toStr() + "/" + m.fixture.cases.count().toStr() + " " + item.title
  m.classification.text = item.classification
  m.notes.text = item.notes
  m.reference.removeChildrenIndex(m.reference.getChildCount(),0)
  m.candidate.removeChildrenIndex(m.candidate.getChildCount(),0)
  addNodes(m.reference,item.reference.views.base)
  addNodes(m.candidate,item.candidate.views.base)
  print "EFFECT_RECIPE "; item.id; " "; item.classification
end sub

sub addNodes(parent, specs)
  for each spec in specs
    node = parent.createChild(spec.subType)
    fields = {}
    for each key in spec
      if key <> "subType" and key <> "children" and key <> "effectStyleKey" and key <> "uri" then fields[key] = spec[key]
    end for
    node.setFields(fields)
    if spec.effectStyleKey <> invalid and node.hasField("effect")
      if node.hasField("shaderCompatible") then node.shaderCompatible = true
      effect = CreateObject("roSGNode","Effect")
      effect.setFields(m.fixture.effects[spec.effectStyleKey])
      node.effect = effect
    end if
    if spec.uri <> invalid then node.uri = spec.uri
    if spec.children <> invalid then addNodes(node,spec.children)
  end for
end sub

function onKeyEvent(key, press) as boolean
  if not press then return false
  if key = "right" or key = "left"
    if key = "right" then delta = 1 else delta = -1
    m.index = (m.index + delta + m.fixture.cases.count()) mod m.fixture.cases.count()
    m.midpoint = false
    showCase()
    return true
  end if
  if key = "OK"
    m.midpoint = not m.midpoint
    shift = 0
    if m.midpoint then shift = -285
    for each id in ["referenceMoving","candidateMoving"]
      moving = m.top.findNode(id)
      if moving <> invalid then moving.translation = [shift,0]
    end for
    return true
  end if
  return false
end function
