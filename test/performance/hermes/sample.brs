' Sample the first unmeasured warm-up on the real native tree. Keep stable object
' identities across detach/reattach and avoid serializing the entire SG graph.
if m.captureFrames = invalid
    m.captureFrames = []
    m.captureId = 0
end if
pending = [[captureRoot, 0]]
snapshot = []
i = 0
while i < pending.count()
    entry = pending[i]
    i = i + 1
    child = entry[0]
    if not child.hasField("spikeId")
        child.addField("spikeId", "integer", false)
        m.captureId = m.captureId + 1
        child.spikeId = m.captureId
    end if
    uid = child.spikeId
    kind = child.subtype()
    fields = {translation: child.translation, scale: child.scale, visible: child.visible, opacity: child.opacity, clippingRect: child.clippingRect}
    if kind = "Rectangle" or kind = "Label"
        fields.width = child.width
        fields.height = child.height
        fields.color = child.color
    end if
    if kind = "Label" then fields.text = child.text
    snapshot.push([uid, entry[1], kind, fields])
    for each nested in child.getChildren(-1, 0)
        pending.push([nested, uid])
    end for
end while
m.captureFrames.push(formatJson([captureFocus, snapshot]))
