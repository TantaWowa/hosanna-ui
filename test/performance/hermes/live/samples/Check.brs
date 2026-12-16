' Read the applied native tree independently of the JS/HSC view state.
' Keep scene traversal and serialisation outside the measured input sequence.
sub checkpoint()
    state = { at: m.clock.totalMicroseconds(), frames: m.results.samples.count(), available: m.memory.getChannelAvailableMemory(), limit: m.memory.getChannelMemoryLimit() }
    nodes = []
    inspectSample(m.anchor, 0, 0, nodes)
    state.count = nodes.count()
    m.results.checks.push(state)
    print "SAMPLE_TREE "; formatJson(nodes)
    print "LIVE_CHECK "; formatJson(state)
    if m.disposed then print "LIVE_RESULT "; formatJson(m.results)
end sub

sub inspectSample(node, x, y, nodes)
    if not node.hasField("translation") then return
    if not node.visible or node.opacity = 0 then return
    x = x + node.translation[0]
    y = y + node.translation[1]
    kind = node.subtype()
    if kind = "LiveLabel" then kind = "Label"
    if kind = "Label" or kind = "Poster" or kind = "Rectangle"
        if x < 1920 and x + node.width >= 0 and y < 1080 and y + node.height >= 0
            fields = [kind, node.id, x, y, node.width, node.height, node.opacity]
            if kind = "Label"
                fields.push(node.text)
                fields.push(node.color)
                if node.font <> invalid
                    fields.push(node.font.uri)
                    fields.push(node.font.size)
                end if
                fields.push(node.horizAlign)
                fields.push(node.vertAlign)
                fields.push(node.wrap)
                fields.push(node.numLines)
                fields.push(node.maxLines)
                fields.push(node.lineSpacing)
            else if kind = "Poster"
                fields.push(node.uri)
                fields.push(node.blendColor)
                fields.push(node.loadStatus)
                fields.push(node.loadDisplayMode)
            else
                fields.push(node.color)
            end if
            nodes.push(fields)
        end if
    end if
    for each child in node.getChildren(-1, 0)
        inspectSample(child, x, y, nodes)
    end for
end sub
