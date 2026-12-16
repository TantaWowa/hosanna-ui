sub checkpoint()
    state = { at: m.clock.totalMicroseconds(), frames: m.results.samples.count(), available: m.memory.getChannelAvailableMemory(), limit: m.memory.getChannelMemoryLimit(), title: "", selection: "", cards: [], reused: 0, reparented: 0 }
    walkTree(m.anchor, 0, 0, state)
    m.results.checks.push(state)
    print "LIVE_CHECK "; formatJson(state)
    if m.disposed = true then print "LIVE_RESULT "; formatJson(m.results)
end sub

sub walkTree(node, x, y, state)
    if not node.hasField("translation") then return
    if not node.visible or node.opacity = 0 then return
    point = node.translation
    x = x + point[0]
    y = y + point[1]
    if node.subtype() = "Label"
        if node.text = "THE NIGHT SKY"
            state.title = node.text
        else if node.id = "title"
            parent = node.getParent()
            code = invalid
            bg = invalid
            for each sibling in parent.getChildren(-1, 0)
                if sibling.id = "code" then code = sibling
                if sibling.id = "background" then bg = sibling
            end for
            if code <> invalid and bg <> invalid
                if x > -230 and x < 1920 and y >= 126 and y < 1026 then state.cards.push([node.text, code.text, x, y, bg.color])
                found = false
                for each prior in m.seen
                    if prior.label.isSameNode(node)
                        found = true
                        if prior.code <> code.text then state.reused++
                        if not prior.parent.isSameNode(parent) then state.reparented++
                    end if
                end for
                if not found then m.seen.push({label:node, parent:parent, code:code.text})
            end if
        else if left(node.text, 8) = "Selected"
            state.selection = node.text
        end if
    end if
    for each child in node.getChildren(-1, 0)
        walkTree(child, x, y, state)
    end for
end sub
