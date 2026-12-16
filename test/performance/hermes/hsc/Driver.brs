sub attachDriver(parent)
    m.name = "Hosanna    /    HSC replay"
    m.driver = parent.createChild("Group")
    m.driver.addFields({command: 0, applied: ""})
    m.driver.observeField("command", "onCommand")
    m.nodes = [m.driver]
    m.ops = parseJson(readAsciiFile("pkg:/ops.json"))
end sub

sub onCommand(e)
    seq = e.getData()
    start = m.clock.totalMicroseconds()
    writes = replayHsc(m.nodes, m.ops[seq - 1])
    phase = m.plan[seq - 1].phase
    if phase = "remove" then m.nodes[1000] = invalid
    if phase = "clear" or phase = "dispose" then m.nodes = [m.driver]
    elapsed = m.clock.totalMicroseconds() - start
    m.driver.applied = seq.toStr() + "|" + elapsed.toStr() + "|0|" + writes.toStr() + "|" + writes.toStr() + "|0"
end sub
