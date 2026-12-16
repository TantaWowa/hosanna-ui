' Only the field transport is different. The packaged Hosanna Task owns all work.
sub attachTaskBridge(anchor)
    m.liveTaskAnchor = anchor
    anchor.observeField("taskCommand", "onLiveTaskCommand")
end sub

sub onLiveTaskCommand(event)
    command = parseJson(event.getData())
    if command.control = "RUN"
        task = createObject("roSGNode", "AsyncManagerTask")
        task.id = command.id
        task.functionName = "HosannaTask_execute"
        task.observeField("event", "onLiveTaskEvent")
        m.liveAsyncTask = task
        task.control = "RUN"
    else if command.control = "STOP"
        releaseTaskBridge()
    else
        print "LIVE_TASK request "; command.id; " "; command.scope; "."; command.handler
        m.liveAsyncTask.command = command
    end if
end sub

sub onLiveTaskEvent(event)
    if m.liveTaskAnchor = invalid then return
    result = event.getData()
    print "LIVE_TASK event "; result.id; " "; result.state
    m.liveTaskAnchor.taskEvent = formatJson(result)
end sub

sub releaseTaskBridge()
    if m.liveTaskAnchor <> invalid
        m.liveTaskAnchor.unobserveField("taskCommand")
        m.liveTaskAnchor = invalid
    end if
    if m.liveAsyncTask <> invalid
        m.liveAsyncTask.unobserveField("event")
        m.liveAsyncTask.control = "STOP"
        m.liveAsyncTask = invalid
    end if
end sub
