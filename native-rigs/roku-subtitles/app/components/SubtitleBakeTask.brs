sub init()
    m.top.functionName = "runWorker"
end sub

sub runWorker()
    port = CreateObject("roMessagePort")
    m.top.ObserveField("request", port)
    m.registry = CreateObject("roFontRegistry")
    m.fontUri = "pkg:/fonts/Poppins-Medium.ttf"
    m.fontFamily = "Poppins"
    if CreateObject("roFileSystem").Exists("pkg:/fonts/Gotham-Medium.otf")
        m.fontUri = "pkg:/fonts/Gotham-Medium.otf"
        m.fontFamily = "Gotham"
    end if
    registered = m.registry.Register(m.fontUri)
    families = m.registry.GetFamilies()
    for each family in families
        print "SUBTITLE font family "; family
        if Instr(1, family, m.fontFamily) > 0 then m.fontFamily = family
    end for
    m.fontReady = registered and m.registry.GetFont(m.fontFamily, 48, false, false) <> invalid
    m.files = []
    m.runId = CreateObject("roDeviceInfo").GetRandomUUID()
    m.metrics = invalid
    m.glyphStyle = ""
    m.glyphBudget = 12 * 1024 * 1024
    tests = { passed: 0, failed: 0 }
    layoutTests = { passed: 0, failed: 0 }
    if CreateObject("roAppInfo").GetValue("subtitle_self_tests") = "1"
        tests = SubtitleCoreTests()
        print "SUBTITLE core-tests "; FormatJson(tests)
        testFont = m.registry.GetFont(m.fontFamily, 96, false, false)
        if testFont = invalid then testFont = m.registry.GetDefaultFont(96, false, false)
        layoutTests = SubtitleLayoutTests(testFont)
        print "SUBTITLE layout-tests "; FormatJson(layoutTests)
    end if
    m.top.catalog = {
        stress: SubtitleParseSrt(ReadAsciiFile("pkg:/subtitles/layout-stress.srt"))
        bunny: SubtitleParseSrt(ReadAsciiFile("pkg:/subtitles/big-buck-bunny.srt"))
        fontUri: m.fontUri
        fontFamily: m.fontFamily
        fontReady: m.fontReady
        tests: tests
        layoutTests: layoutTests
    }
    m.top.ready = true
    while true
        event = Wait(0, port)
        if Type(event) = "roSGNodeEvent"
            request = event.GetData()
            if request <> invalid
                cleanFiles(request.keep)
                if request.kind = "bake"
                    result = bakeSubtitle(request)
                    m.top.result = result
                else if request.kind = "warm"
                    m.top.result = warmGlyphs(request)
                else if request.kind = "benchmark"
                    m.top.result = benchmarkStrategies(request)
                else
                    m.top.result = { generation: request.generation, serial: request.serial, cleanup: true }
                end if
            end if
        end if
    end while
end sub

sub cleanFiles(keep as object)
    remaining = []
    for each path in m.files
        if keep.DoesExist(path)
            remaining.Push(path)
        else
            DeleteFile(path)
        end if
    end for
    m.files = remaining
end sub

sub prepareFont(style as object)
    if m.metrics = invalid or m.metrics.size <> style.size
        font = m.registry.GetFont(m.fontFamily, style.size * 2, false, false)
        if font = invalid then font = m.registry.GetDefaultFont(style.size * 2, false, false)
        m.metrics = { font: font, size: style.size, widths: invalid }
    end if
    radius = Int(style.outline * 2 + 0.5)
    key = style.size.ToStr() + ":" + radius.ToStr()
    if m.glyphStyle <> key
        m.glyphStyle = key
        m.glyphs = {}
        m.glyphs.SetModeCaseSensitive()
        m.glyphOrder = []
        m.glyphBytes = 0
        m.warmIndex = 1
        m.radius = radius
        m.offsets = []
        for dy = -radius to radius
            for dx = -radius to radius
                if dx * dx + dy * dy <= radius * radius then m.offsets.Push({ x: dx, y: dy })
            end for
        end for
        m.underFont = m.registry.GetFont(m.fontFamily, style.size * 2 + radius * 2, false, false)
        if m.underFont = invalid then m.underFont = m.registry.GetDefaultFont(style.size * 2 + radius * 2, false, false)
    end if
end sub

function glyphMask(character as string) as dynamic
    if m.glyphs.DoesExist(character)
        m.glyphHits++
        return m.glyphs[character]
    end if
    m.glyphMisses++
    pad = m.radius + 2
    width = m.metrics.font.GetOneLineWidth(character, 100000) + pad * 2 + 2
    height = m.metrics.font.GetOneLineHeight() + pad * 2 + 2
    fill = CreateObject("roBitmap", { width: width, height: height, AlphaEnable: true })
    outline = CreateObject("roBitmap", { width: width, height: height, AlphaEnable: true })
    if fill = invalid or outline = invalid then return invalid
    fill.Clear(&h00000000)
    outline.Clear(&h00000000)
    fill.DrawText(character, pad, pad, &hFFFFFFFF, m.metrics.font)
    if m.radius > 0
        for each offset in m.offsets
            outline.DrawText(character, pad + offset.x, pad + offset.y, &hFFFFFFFF, m.metrics.font)
        end for
    end if
    fill.Finish()
    outline.Finish()
    entry = { fill: fill, outline: outline, pad: pad, bytes: width * height * 8 }
    while m.glyphOrder.Count() > 0 and m.glyphBytes + entry.bytes > m.glyphBudget
        victim = m.glyphOrder.Shift()
        m.glyphBytes -= m.glyphs[victim].bytes
        m.glyphs.Delete(victim)
    end while
    m.glyphs[character] = entry
    m.glyphOrder.Push(character)
    m.glyphBytes += entry.bytes
    return entry
end function

function warmGlyphs(request as object) as object
    prepareFont(request.style)
    timer = CreateObject("roTimespan")
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?'-:"
    m.glyphHits = 0
    m.glyphMisses = 0
    for i = 1 to 4
        if m.warmIndex > Len(alphabet) then exit for
        glyphMask(Mid(alphabet, m.warmIndex, 1))
        m.warmIndex++
    end for
    return { generation: request.generation, warm: true, complete: m.warmIndex > Len(alphabet), glyphCount: m.glyphs.Count(), glyphBytes: m.glyphBytes, warmMs: timer.TotalMilliseconds() }
end function

function bakeSubtitle(request as object) as object
    if request.delayMs > 0 then Sleep(request.delayMs)
    timer = CreateObject("roTimespan")
    style = request.style
    result = { generation: request.generation, serial: request.serial, key: request.key, strategy: style.strategy, error: "", bakeMs: 0, startedAt: CreateObject("roDateTime").ToISOString("milliseconds"), reason: request.reason }
    prepareFont(style)
    m.glyphHits = 0
    m.glyphMisses = 0
    m.drawCalls = 0
    metrics = m.metrics
    spacing = style.spacing
    if style.strategy = "line8" or style.strategy = "underlay" then spacing = 0
    wrapMetrics = metrics
    if style.strategy = "underlay" then wrapMetrics = { font: m.underFont, widths: invalid }
    lines = SubtitleWrap(request.text, wrapMetrics, spacing, style.wrapWidth)
    pad = Int(style.outline + 2.5)
    lineHeight = Int(style.size * style.lineHeight / 100.0 + 0.5)
    fontHeight = metrics.font.GetOneLineHeight() / 2.0
    width = 1
    layouts = []
    for each line in lines
        lineWidth = SubtitleWidth(line, metrics, spacing)
        underWidth = lineWidth
        if style.strategy = "underlay" then underWidth = m.underFont.GetOneLineWidth(line, 100000) / 2.0
        width = Int(SubtitleClamp(underWidth + 1, width, 1800))
        layouts.Push({ text: line, width: lineWidth, underWidth: underWidth, glyphs: [] })
    end for
    if style.strategy = "underlay" then fontHeight = m.underFont.GetOneLineHeight() / 2.0
    width += pad * 2
    height = Int(fontHeight + (lines.Count() - 1) * lineHeight + pad * 2 + 1)
    result.width = width
    result.height = height
    result.lines = lines.Count()
    result.fontHeight = fontHeight
    result.ascent = metrics.font.GetAscent() / 2.0
    result.descent = metrics.font.GetDescent() / 2.0
    if height > 900 or width > 1900
        result.error = "Caption exceeds the rig's bitmap bounds"
        return result
    end if
    for i = 0 to layouts.Count() - 1
        layout = layouts[i]
        x = pad
        if style.align = "center" then x = (width - layout.width) / 2
        if style.align = "right" then x = width - pad - layout.width
        if style.strategy = "underlay" and style.align = "left" then x += (layout.underWidth - layout.width) / 2
        if style.strategy = "underlay" and style.align = "right" then x -= (layout.underWidth - layout.width) / 2
        layout.x = Int(x * 2)
        layout.y = (pad + i * lineHeight) * 2
        if style.strategy = "glyph" or spacing <> 0 then layout.glyphs = SubtitleGlyphPositions(layout.text, metrics, spacing)
    end for
    result.layoutMs = timer.TotalMilliseconds()
    for each layout in layouts
        if style.strategy = "glyph"
            for each position in layout.glyphs
                if position.character <> " "
                    if glyphMask(position.character) = invalid
                        result.error = "Glyph allocation failed"
                        return result
                    end if
                end if
            end for
        end if
    end for
    result.glyphMs = timer.TotalMilliseconds() - result.layoutMs
    output = CreateObject("roBitmap", { width: width, height: height, AlphaEnable: true })
    if output = invalid
        result.error = "Bitmap allocation failed"
        return result
    end if
    output.Clear(&h00000000)
    for tileX = 0 to width - 1 step 900
        tileWidth = Int(SubtitleClamp(width - tileX, 1, 900))
        outline = CreateObject("roBitmap", { width: tileWidth * 2, height: height * 2, AlphaEnable: true })
        fill = CreateObject("roBitmap", { width: tileWidth * 2, height: height * 2, AlphaEnable: true })
        if outline = invalid or fill = invalid
            result.error = "Tile allocation failed"
            return result
        end if
        outline.Clear(&h00000000)
        fill.Clear(&h00000000)
        for each layout in layouts
            x = layout.x - tileX * 2
            y = layout.y
            if style.strategy = "glyph"
                for each position in layout.glyphs
                    if position.character <> " "
                        glyph = glyphMask(position.character)
                        if glyph = invalid
                            result.error = "Glyph allocation failed"
                            return result
                        end if
                        gx = x + position.x - glyph.pad
                        gy = y - glyph.pad
                        if m.radius > 0 then outline.DrawScaledObject(gx, gy, 1, 1, glyph.outline, style.outlineColor)
                        fill.DrawScaledObject(gx, gy, 1, 1, glyph.fill, style.foreground)
                        m.drawCalls += 2
                    end if
                end for
            else if style.strategy = "underlay"
                if m.radius > 0
                    ux = x + Int(layout.width - layout.underWidth)
                    uy = y + metrics.font.GetAscent() - m.underFont.GetAscent() + m.radius
                    outline.DrawText(layout.text, ux, uy, style.outlineColor, m.underFont)
                    m.drawCalls++
                end if
                fill.DrawText(layout.text, x, y, style.foreground, metrics.font)
                m.drawCalls++
            else
                offsets = m.offsets
                if style.strategy = "line8"
                    r = m.radius
                    d = Int(r * 0.707 + 0.5)
                    offsets = [{ x: -r, y: 0 }, { x: r, y: 0 }, { x: 0, y: -r }, { x: 0, y: r }, { x: -d, y: -d }, { x: d, y: -d }, { x: -d, y: d }, { x: d, y: d }]
                end if
                if m.radius > 0
                    for each offset in offsets
                        drawLine(outline, layout, x + offset.x, y + offset.y, style.outlineColor, spacing)
                    end for
                end if
                drawLine(fill, layout, x, y, style.foreground, spacing)
            end if
        end for
        outline.Finish()
        fill.Finish()
        if m.radius > 0 then output.DrawScaledObject(tileX, 0, 0.5, 0.5, outline, &hFFFFFF99)
        output.DrawScaledObject(tileX, 0, 0.5, 0.5, fill)
    end for
    output.Finish()
    result.drawMs = timer.TotalMilliseconds() - result.layoutMs - result.glyphMs
    png = output.GetPng(0, 0, width, height)
    if png = invalid
        result.error = "PNG encoding failed"
        return result
    end if
    path = "tmp:/subtitle-" + m.runId + "-" + request.serial.ToStr() + ".png"
    if not png.WriteFile(path)
        result.error = "PNG write failed"
        return result
    end if
    m.files.Push(path)
    result.uri = path
    result.bytes = width * height * 4
    result.pngBytes = png.Count()
    result.bakeMs = timer.TotalMilliseconds()
    result.pngMs = result.bakeMs - result.layoutMs - result.glyphMs - result.drawMs
    result.glyphCount = m.glyphs.Count()
    result.glyphBytes = m.glyphBytes
    result.glyphHits = m.glyphHits
    result.glyphMisses = m.glyphMisses
    result.drawCalls = m.drawCalls
    result.endedAt = CreateObject("roDateTime").ToISOString("milliseconds")
    print "SUBTITLE baked "; FormatJson(result)
    return result
end function

sub drawLine(bitmap as object, layout as object, x as integer, y as integer, color as integer, spacing as float)
    if spacing = 0
        bitmap.DrawText(layout.text, x, y, color, m.metrics.font)
        m.drawCalls++
        return
    end if
    for each position in layout.glyphs
        bitmap.DrawText(position.character, x + position.x, y, color, m.metrics.font)
        m.drawCalls++
    end for
end sub

function benchmarkStrategies(request as object) as object
    results = []
    for each strategy in ["round", "glyph", "line8", "underlay"]
        Sleep(750)
        if strategy = "glyph" then m.glyphStyle = ""
        style = {}
        style.Append(request.style)
        style.strategy = strategy
        style.spacing = 0
        samples = []
        for sample = 0 to 3
            job = { generation: request.generation, serial: -request.serial * 10 - sample, key: "benchmark", reason: "benchmark", style: style, text: request.text, delayMs: 0 }
            result = bakeSubtitle(job)
            if result.error <> "" then return { generation: request.generation, benchmark: true, error: result.error, comparisons: [] }
            samples.Push(result)
            cleanFiles(request.keep)
        end for
        summary = { strategy: strategy, coldMs: samples[0].bakeMs, warmMs: 0, drawMs: 0, pngMs: 0, glyphMs: samples[0].glyphMs, samples: 3 }
        for sample = 1 to 3
            summary.warmMs += samples[sample].bakeMs
            summary.drawMs += samples[sample].drawMs
            summary.pngMs += samples[sample].pngMs
        end for
        summary.warmMs = Int(summary.warmMs / 3)
        summary.drawMs = Int(summary.drawMs / 3)
        summary.pngMs = Int(summary.pngMs / 3)
        results.Push(summary)
    end for
    print "SUBTITLE benchmark "; FormatJson(results)
    return { generation: request.generation, benchmark: true, error: "", comparisons: results, glyphCount: m.glyphs.Count(), glyphBytes: m.glyphBytes }
end function
