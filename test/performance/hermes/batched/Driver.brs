sub attachDriver(parent)
    m.name = "Hosanna    /    Batched Hermes replay"
    m.driver = parent.createChild("SpikeRenderer")
    m.driver.addFields({applied: ""})
    m.driver.observeField("batch", "onBatch")
    m.nodes = [m.driver]
end sub

sub onBatch(e)
    start = m.clock.totalMicroseconds()
    payload = e.getData()
    batch = parseJson(payload)
    seq = batch[0]
    singles = 0
    groups = 0
    groupedFields = 0
    for each op in batch[2]
        kind = op[0]
        uid = op[1]
        arg = op[2]
        if kind = "s"
            m.nodes[uid][arg] = op[3]
            singles++
        else if kind = "g"
            if not m.nodes[uid].setFields(arg) then print "SPIKE_TX_ERROR setFields"
            groups++
            groupedFields += arg.count()
        else if kind = "n"
            m.nodes[uid] = CreateObject("roSGNode", arg)
        else if kind = "a"
            m.nodes[arg].appendChild(m.nodes[uid])
        else if kind = "i"
            m.nodes[arg].insertChild(m.nodes[uid], op[3])
        else if kind = "r"
            m.nodes[arg].removeChild(m.nodes[uid])
        else
            print "SPIKE_TX_ERROR unexpected command"
        end if
    end for
    phase = m.plan[seq - 1].phase
    if phase = "remove" then m.nodes[1000] = invalid
    if phase = "clear" or phase = "dispose" then m.nodes = [m.driver]
    elapsed = m.clock.totalMicroseconds() - start
    writes = singles + groupedFields
    m.driver.applied = seq.toStr() + "|" + batch[1].toStr() + "|1|" + writes.toStr() + "|" + singles.toStr() + "|" + groups.toStr() + "|" + elapsed.toStr() + "|" + len(payload).toStr()
end sub
