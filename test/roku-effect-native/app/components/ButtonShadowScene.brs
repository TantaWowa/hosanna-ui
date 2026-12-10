' Direct SceneGraph experiment. No Hosanna Shape changes or runtime bitmap drawing.
sub init()
  m.nativeOnly = m.top.nativeOnly
  if m.nativeOnly
    m.fixture = ParseJson(ReadAsciiFile("pkg:/native-shadows.json"))
  else
    m.fixture = ParseJson(ReadAsciiFile("pkg:/shadows.json"))
  end if
  m.presetIndex = 0
  m.gallery = true
  m.galleryApproachIndex = 2
  m.approaches = ["linear", "radial", "poster", "native-linear", "native-radial"]
  if m.nativeOnly
    m.approaches = ["native-linear", "native-radial"]
    m.galleryApproachIndex = 0
  end if
  m.shadowMode = 0
  m.shadowModes = ["Authored shadows", "4x DIAGNOSTIC (not Figma)", "OUTER SHADOWS OFF", "SHADOWS ONLY (4x diagnostic)"]
  m.forceFallback = false
  m.wide = false
  m.light = true
  m.showBevel = true
  m.modeNotice = ""
  m.effectSupported = false
  probe = CreateObject("roSGNode", "Rectangle")
  if probe.hasField("effect")
    effect = CreateObject("roSGNode", "Effect")
    if effect <> invalid then m.effectSupported = effect.supported
  end if
  m.content = m.top.createChild("Group")
  showGallery()
  m.top.setFocus(true)
end sub

sub showGallery()
  m.content.removeChildrenIndex(m.content.getChildCount(), 0)
  m.top.backgroundColor = "#394658FF"
  title = "Figma buttons and surfaces"
  if m.nativeOnly then title = "Fully native buttons - Rectangles + Effects only"
  addLabel(m.content, title, [96, 42], 1728, 64, "#FFFFFFFF", true)
  mode = m.approaches[m.galleryApproachIndex]
  if not m.effectSupported or m.forceFallback
    if m.nativeOnly or mode = "native-linear" or mode = "native-radial"
      mode = "NATIVE EFFECTS DISABLED - NO IMAGE FALLBACK"
    else
      mode = "IMAGE FALLBACK"
    end if
  end if
  addLabel(m.content, "Effect=" + m.effectSupported.toStr() + " | " + mode + " | " + m.shadowModes[m.shadowMode], [96, 112], 1728, 44, "#BBD8FFFF")
  for index = 0 to m.fixture.presets.count() - 1
    preset = m.fixture.presets[index]
    column = index mod 3
    row = Int(index / 3)
    tile = m.content.createChild("Group")
    tile.translation = [96 + column * 576, 176 + row * 260]
    background = tile.createChild("Rectangle")
    background.width = 552
    background.height = 244
    if m.light then background.color = "#EEF3FAFF" else background.color = "#25364CFF"
    if index = m.presetIndex
      selection = tile.createChild("Rectangle")
      selection.width = 16
      selection.height = 244
      selection.color = "#48E5E8FF"
    end if
    if m.light then textColor = "#172A40FF" else textColor = "#FFFFFFFF"
    addLabel(tile, (index + 1).toStr() + "  " + preset.title, [24, 4], 508, 44, textColor)
    body = tile.createChild("Group")
    body.translation = [28, 80]
    body.scale = [0.72, 0.72]
    m.buttonWidth = preset.surface.width
    m.buttonHeight = preset.surface.height
    addSurfaceContent(body, preset, m.approaches[m.galleryApproachIndex])
  end for
  addLabel(m.content, "D-pad: choose  OK: compare  Play: method  Rewind: shadows  *: effects  Replay: background", [96, 976], 1728, 44, "#FFFFFFFF")
  help = "Forward: native / hybrid. Rewind: authored / 4x / off / shadow only. Back returns to gallery."
  if m.modeNotice <> "" then help = m.modeNotice
  addLabel(m.content, help, [96, 1020], 1728, 40, "#BBD8FFFF")
  if m.nativeOnly then auditNativeNodes(m.content, "gallery")
  print "BUTTON_SHADOW_GALLERY selected="; m.fixture.presets[m.presetIndex].id; " approach="; m.approaches[m.galleryApproachIndex]; " forcedFallback="; m.forceFallback; " shadowMode="; m.shadowMode
end sub

sub showComparison()
  m.content.removeChildrenIndex(m.content.getChildCount(), 0)
  preset = m.fixture.presets[m.presetIndex]
  m.buttonWidth = preset.surface.width
  if m.wide then m.buttonWidth = 688
  m.buttonHeight = preset.surface.height
  if m.light then background = "#394658FF" else background = "#101E32FF"
  m.top.backgroundColor = background

  title = "Hybrid and fully native button comparison"
  if m.nativeOnly then title = "Fully native comparison - no shape images or masks"
  addLabel(m.content, title, [96, 54], 1728, 64, "#FFFFFFFF", true)
  mode = "AUTO"
  if m.forceFallback then mode = "FORCED IMAGE FALLBACK"
  if m.nativeOnly and m.forceFallback then mode = "NATIVE EFFECTS DISABLED"
  status = "Effect.supported=" + m.effectSupported.toStr() + " | " + mode
  status += " | " + preset.title + " | width=" + m.buttonWidth.toStr() + " | bevel=" + m.showBevel.toStr()
  addLabel(m.content, status, [96, 128], 1728, 48, "#BBD8FFFF")
  geometry = preset.id + " | outer layers=" + preset.outerShadows.count().toStr()
  geometry += " | " + m.shadowModes[m.shadowMode] + " | Insets/blur approximated."
  addLabel(m.content, geometry, [96, 182], 1728, 48, "#BBD8FFFF")

  m.panelWidth = 552
  m.panelScale = 0.72
  if m.nativeOnly
    m.panelWidth = 832
    m.panelScale = 1
    addPanel([96, 254], "Native surface + linear shadow", "native-linear", preset)
    addPanel([992, 254], "Native surface + radial shadow", "native-radial", preset)
    addLabel(m.content, "Both candidates use Rectangles, Effects and native labels. The arrow also uses Rectangles.", [96, 634], 1728, 80, "#BBD8FFFF")
    addLabel(m.content, "Blurred/inset shadows and backdrop blur remain approximations; no image fallback is used here.", [96, 714], 1728, 80, "#BBD8FFFF")
    auditNativeNodes(m.content, "comparison")
  else
    addPanel([96, 254], "1  Image baseline", "reference", preset)
    addPanel([672, 254], "2  Hybrid linear", "linear", preset)
    addPanel([1248, 254], "3  Fully native linear", "native-linear", preset)
    addPanel([96, 594], "4  Shadow Poster", "poster", preset)
    addPanel([672, 594], "5  Hybrid radial", "radial", preset)
    addPanel([1248, 594], "6  Fully native radial", "native-radial", preset)
  end if

  addLabel(m.content, "L/R: style OK: resize Up: effects Down: backdrop Play: bevel Rew: shadows Fwd: mode Back: gallery", [96, 946], 1728, 44, "#FFFFFFFF")
  help = "Cyan marks the surface bottom. Image baseline omits insets; gradient candidates approximate them."
  if m.modeNotice <> "" then help = m.modeNotice
  addLabel(m.content, help, [96, 994], 1728, 40, "#BBD8FFFF")
  print "BUTTON_SHADOW preset="; preset.id; " supported="; m.effectSupported; " forcedFallback="; m.forceFallback; " width="; m.buttonWidth; " light="; m.light
end sub

sub addPanel(position, title, approach, preset)
  panel = m.content.createChild("Group")
  panel.translation = position
  if m.light then panelColor = "#EEF3FAFF" else panelColor = "#25364CFF"
  backdrop = panel.createChild("Rectangle")
  backdrop.width = m.panelWidth
  backdrop.height = 304
  backdrop.color = panelColor
  if m.light then textColor = "#172A40FF" else textColor = "#FFFFFFFF"
  addLabel(panel, title, [28, 16], m.panelWidth - 56, 48, textColor, true)
  body = panel.createChild("Group")
  body.translation = [28, 94]
  body.scale = [m.panelScale, m.panelScale]
  path = addSurfaceContent(body, preset, approach)
  guide = body.createChild("Rectangle")
  guide.translation = [0, m.buttonHeight + 1]
  guide.width = m.buttonWidth
  guide.height = 2
  guide.color = "#48E5E8FF"
  caption = addLabel(panel, path, [28, 218], m.panelWidth - 56, 80, textColor)
  caption.wrap = true
  caption.maxLines = 2
end sub

function addSurfaceContent(body, preset, approach)
  if approach = "native-linear" or approach = "native-radial"
    return addNativeButton(body, preset, approach)
  end if
  if preset.backdropProbe = true then addTransparencyProbe(body)
  diagnostic = m.shadowMode = 1 or m.shadowMode = 3
  shadowOnly = m.shadowMode = 3
  shadowKey = preset.id + "Shadow"
  referenceKey = preset.id + "Reference"
  if diagnostic
    shadowKey = preset.id + "DiagnosticShadow"
    referenceKey = preset.id + "DiagnosticReference"
  end if
  path = "Surface image + baked shadow"
  if approach = "reference"
    if shadowOnly
      addPatch(body, m.fixture.compiled[shadowKey], "reference-shadow-" + preset.id)
      return "Image shadow only"
    else if m.shadowMode = 2
      addPatch(body, m.fixture.compiled[preset.id + "Surface"], "reference-surface-" + preset.id)
      path = "Surface only; shadow off"
    else
      addPatch(body, m.fixture.compiled[referenceKey], "reference-" + preset.id)
    end if
  else
    useEffect = m.effectSupported and not m.forceFallback and approach <> "poster"
    if m.shadowMode = 2
      path = "Surface only; shadow off"
    else if useEffect
      addGradientShadow(body, approach, preset)
      path = approach + " shadow + surface PNG"
    else
      addPatch(body, m.fixture.compiled[shadowKey], approach + "-shadow-" + preset.id)
      path = "Shadow PNG + surface PNG"
      if approach <> "poster" then path = "FALLBACK: " + path
    end if
    if shadowOnly then return path + "; shadow only"
    if preset.backdropProbe = true then restoreTransparencyBackdrop(body, preset)
    addPatch(body, m.fixture.compiled[preset.id + "Surface"], approach + "-surface")
    if m.effectSupported and not m.forceFallback and m.showBevel
      addBevel(body, preset)
      path += " + bevel"
    end if
  end if
  if preset.icon <> invalid
    icon = body.createChild("Poster")
    icon.width = preset.icon.width
    icon.height = preset.icon.height
    icon.translation = [(m.buttonWidth - icon.width) / 2, (m.buttonHeight - icon.height) / 2]
    icon.loadSync = true
    icon.observeField("loadStatus", "onPatchLoadStatus")
    icon.uri = preset.icon.uri
  else
    caption = addLabel(body, preset.text, [0, 0], m.buttonWidth, m.buttonHeight, preset.textColor, true)
    caption.horizAlign = "center"
    caption.vertAlign = "center"
  end if
  return path
end function

function addNativeButton(body, preset, approach)
  if preset.backdropProbe = true then addTransparencyProbe(body)
  if not m.effectSupported or m.forceFallback
    message = addLabel(body, "Effects disabled", [0, 0], m.buttonWidth, 120, preset.textColor)
    message.wrap = true
    message.maxLines = 3
    auditNativeNodes(body, preset.id)
    return "Effects off; no image fallback"
  end if
  shadowApproach = "linear"
  if approach = "native-radial" then shadowApproach = "radial"
  if m.shadowMode <> 2 then addGradientShadow(body, shadowApproach, preset)
  if m.shadowMode = 3
    auditNativeNodes(body, preset.id)
    return "Native shadow only; no images"
  end if

  ' Restore this controlled fixture's known backdrop using rounded Rectangles.
  ' This prevents self-shadow darkening through glass; it is not backdrop blur.
  if Right(preset.surface.fillColor, 2) <> "FF" then addNativeBackdrop(body, preset)
  stroke = preset.surface.strokeWidth
  surface = body.createChild("Rectangle")
  surface.translation = [stroke, stroke]
  surface.width = m.buttonWidth - stroke * 2
  surface.height = m.buttonHeight - stroke * 2
  surface.color = preset.surface.fillColor
  effect = CreateObject("roSGNode", "Effect")
  radius = preset.surface.cornerRadius - stroke
  if radius < 0 then radius = 0
  effect.borderRadius = [radius]
  if stroke > 0
    effect.borderWidth = stroke
    effect.borderPadding = 0
    effect.borderColor = preset.surface.strokeColor
  end if
  surface.effect = effect
  if m.showBevel then addBevel(body, preset)
  if preset.nativeArrow = true or preset.icon <> invalid
    addNativeArrow(body)
  else
    caption = addLabel(body, preset.text, [0, 0], m.buttonWidth, m.buttonHeight, preset.textColor, true)
    caption.horizAlign = "center"
    caption.vertAlign = "center"
  end if
  auditNativeNodes(body, preset.id)
  return "Zero shape images or masks"
end function

sub addNativeBackdrop(parent, preset)
  if preset.backdropProbe = true
    colors = ["#F9D98CFF", "#BCD9F4FF", "#F3C3CCFF", "#B4E4D1FF"]
    stripeWidth = (m.buttonWidth + 32) / 4
    for index = 0 to 3
      leftEdge = -16 + index * stripeWidth
      rightEdge = leftEdge + stripeWidth
      if leftEdge < 0 then leftEdge = 0
      if rightEdge > m.buttonWidth then rightEdge = m.buttonWidth
      stripe = parent.createChild("Rectangle")
      stripe.translation = [leftEdge, 0]
      stripe.width = rightEdge - leftEdge
      stripe.height = m.buttonHeight
      stripe.color = colors[index]
      effect = CreateObject("roSGNode", "Effect")
      radius = preset.surface.cornerRadius
      effect.borderRadius = [0]
      if index = 0 then effect.borderRadius = [radius, 0, 0, radius]
      if index = 3 then effect.borderRadius = [0, radius, radius, 0]
      stripe.effect = effect
    end for
  else
    backdrop = parent.createChild("Rectangle")
    backdrop.width = m.buttonWidth
    backdrop.height = m.buttonHeight
    if m.light then backdrop.color = "#EEF3FAFF" else backdrop.color = "#25364CFF"
    effect = CreateObject("roSGNode", "Effect")
    effect.borderRadius = [preset.surface.cornerRadius]
    backdrop.effect = effect
  end if
end sub

sub addNativeArrow(parent)
  cx = m.buttonWidth / 2
  cy = m.buttonHeight / 2
  addNativeArrowBar(parent, [cx - 32, cy - 4], 64, 0)
  addNativeArrowBar(parent, [cx - 6.625, cy - 20], 45.25, -0.7853981634)
  addNativeArrowBar(parent, [cx - 6.625, cy + 12], 45.25, 0.7853981634)
end sub

sub addNativeArrowBar(parent, position, width, rotation)
  bar = parent.createChild("Rectangle")
  bar.translation = position
  bar.width = width
  bar.height = 8
  bar.color = "#FFFFFFFF"
  bar.scaleRotateCenter = [width / 2, 4]
  bar.rotation = rotation
  effect = CreateObject("roSGNode", "Effect")
  effect.borderRadius = [4]
  bar.effect = effect
end sub

sub auditNativeNodes(root, scope)
  counts = nativeNodeCounts(root)
  print "NATIVE_BUTTON_AUDIT "; scope; " imagesOrMasks="; counts.assets; " rectangles="; counts.rectangles; " effects="; counts.effects
end sub

function nativeNodeCounts(root) as object
  counts = {assets: 0, rectangles: 0, effects: 0}
  kind = root.subtype()
  if kind = "Poster" or kind = "MaskGroup" then counts.assets++
  if kind = "Rectangle" then counts.rectangles++
  if root.hasField("effect")
    if root.effect <> invalid then counts.effects++
  end if
  for index = 0 to root.getChildCount() - 1
    child = nativeNodeCounts(root.getChild(index))
    counts.assets += child.assets
    counts.rectangles += child.rectangles
    counts.effects += child.effects
  end for
  return counts
end function

sub addTransparencyProbe(parent)
  ' The backdrop exposes transmitted colour and shadows beyond the surface.
  colors = ["#F9D98CFF", "#BCD9F4FF", "#F3C3CCFF", "#B4E4D1FF"]
  for index = 0 to 3
    stripe = parent.createChild("Rectangle")
    stripe.translation = [-16 + index * (m.buttonWidth + 32) / 4, -12]
    stripe.width = (m.buttonWidth + 32) / 4
    stripe.height = m.buttonHeight + 60
    stripe.color = colors[index]
  end for
end sub

sub restoreTransparencyBackdrop(parent, preset)
  ' Restore the known test backdrop inside the surface mask. This exposes the
  ' transparent fill without letting the shadow silhouette paint its interior.
  compiled = m.fixture.compiled[preset.id + "Surface"]
  if m.buttonWidth = 688 then compiled = m.fixture.compiled[preset.id + "WideSurface"]
  mask = parent.createChild("MaskGroup")
  mask.maskSize = [m.buttonWidth, m.buttonHeight]
  mask.clippingRect = [0, 0, m.buttonWidth, m.buttonHeight]
  mask.maskUri = compiled.maskUri
  addTransparencyProbe(mask)
end sub

sub addGradientShadow(parent, approach, preset)
  shadows = preset.outerShadows
  if m.shadowMode = 1 or m.shadowMode = 3 then shadows = preset.diagnosticOuterShadows
  for each shadow in shadows
    addShadowLayer(parent, approach, shadow)
  end for
end sub

sub addShadowLayer(parent, approach, shadow)
  node = parent.createChild("Rectangle")
  node.width = m.buttonWidth
  node.height = m.buttonHeight
  node.translation = [shadow.x, shadow.y]
  node.color = "#00000000"
  effect = CreateObject("roSGNode", "Effect")
  if approach = "linear"
    node.height += shadow.blur
    effect.setFields(shadow.linearEffect)
  else
    ' An expanded radial fade is an approximation, not Gaussian blur.
    reach = shadow.blur + shadow.spread
    node.width += reach * 2
    node.height += reach * 2
    node.translation = [shadow.x - reach, shadow.y - reach]
    effect.setFields(shadow.radialEffect)
  end if
  node.effect = effect
end sub

sub addBevel(parent, preset)
  bevel = preset.bevel
  if bevel.glowEffect <> invalid
    glow = parent.createChild("Rectangle")
    glow.width = m.buttonWidth
    glow.height = m.buttonHeight
    glow.color = "#00000000"
    effect = CreateObject("roSGNode", "Effect")
    effect.setFields(bevel.glowEffect)
    glow.effect = effect
  end if
  for each band in bevel.rings
    ring = parent.createChild("Rectangle")
    ring.translation = [band.width, band.width]
    ring.width = m.buttonWidth - band.width * 2
    ring.height = m.buttonHeight - band.width * 2
    ring.color = "#00000000"
    effect = CreateObject("roSGNode", "Effect")
    effect.setFields(band.effect)
    ring.effect = effect
  end for
end sub

sub addPatch(parent, compiled, id)
  node = parent.createChild("Poster")
  node.id = id
  node.width = m.buttonWidth + compiled.sizeOffset[0]
  node.height = m.buttonHeight + compiled.sizeOffset[1]
  node.loadWidth = node.width
  node.loadHeight = node.height
  node.loadDisplayMode = "scaleToFill"
  node.translation = compiled.translationOffset
  node.loadSync = true
  node.observeField("loadStatus", "onPatchLoadStatus")
  node.uri = compiled.uri
end sub

sub onPatchLoadStatus(event)
  if event.getData() = "failed"
    node = event.getRoSGNode()
    print "BUTTON_SHADOW_ASSET_FAILED "; node.id; " "; node.uri
  end if
end sub

function addLabel(parent, text, position, width, height, color, bold = false)
  node = parent.createChild("Label")
  node.text = text
  node.translation = position
  node.width = width
  node.height = height
  node.color = color
  if bold then node.font = "font:MediumBoldSystemFont" else node.font = "font:SmallSystemFont"
  return node
end function

function onKeyEvent(key, press) as boolean
  if not press then return false
  if m.gallery then return onGalleryKey(key)
  if key = "left" or key = "right"
    delta = 1
    if key = "left" then delta = -1
    count = m.fixture.presets.count()
    m.presetIndex = (m.presetIndex + delta + count) mod count
  else if key = "OK"
    m.wide = not m.wide
  else if key = "up"
    m.forceFallback = not m.forceFallback
  else if key = "down"
    m.light = not m.light
  else if key = "play"
    m.showBevel = not m.showBevel
  else if key = "rewind"
    m.shadowMode = (m.shadowMode + 1) mod m.shadowModes.count()
  else if key = "fastforward"
    toggleComparisonMode()
  else if key = "back"
    m.gallery = true
    showGallery()
    return true
  else
    return false
  end if
  showComparison()
  return true
end function

function onGalleryKey(key) as boolean
  index = m.presetIndex
  count = m.fixture.presets.count()
  if key = "left"
    if index mod 3 > 0 then index--
  else if key = "right"
    if index mod 3 < 2 and index + 1 < count then index++
  else if key = "up"
    if index >= 3 then index -= 3
  else if key = "down"
    if index + 3 < count then index += 3
  else if key = "OK"
    m.gallery = false
    m.wide = false
    showComparison()
    return true
  else if key = "play"
    m.galleryApproachIndex = (m.galleryApproachIndex + 1) mod m.approaches.count()
  else if key = "options"
    m.forceFallback = not m.forceFallback
  else if key = "replay"
    m.light = not m.light
  else if key = "rewind"
    m.shadowMode = (m.shadowMode + 1) mod m.shadowModes.count()
  else if key = "fastforward"
    toggleComparisonMode()
  else
    return false
  end if
  m.presetIndex = index
  showGallery()
  return true
end function

sub toggleComparisonMode()
  path = "pkg:/native-shadows.json"
  if m.nativeOnly then path = "pkg:/shadows.json"
  data = ReadAsciiFile(path)
  if data = ""
    m.modeNotice = "Hybrid data is not included in this image-free package. Native mode remains active."
    return
  end if
  m.fixture = ParseJson(data)
  m.nativeOnly = not m.nativeOnly
  m.forceFallback = false
  m.modeNotice = ""
  if m.nativeOnly
    m.approaches = ["native-linear", "native-radial"]
    m.galleryApproachIndex = 0
  else
    m.approaches = ["linear", "radial", "poster", "native-linear", "native-radial"]
    m.galleryApproachIndex = 2
  end if
end sub
