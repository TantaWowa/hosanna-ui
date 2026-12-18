export interface RokuMainLoopContext {
  screen: object;
  scene: object;
  port: object;
  textToSpeech: object;
  inputObject: object;
  deviceInfo: object;
  memoryMonitor?: object;
  renderFrameTimer?: object;
  sceneClockTimer?: object;
}

export class RokuMainLoopRunner {
  protected launchArgs: object;

  constructor(launchArgs: object) {
    this.launchArgs = launchArgs;
  }

  start(): void {
    if (__ROKU_RENDER_LOOP_MAIN_THREAD__) {
      this.runMainThreadLoop();
      return;
    }

    if (__ROKU_RENDER_LOOP_EVENT__) {
      this.runEventDrivenLoop();
      return;
    }

    this.runTimerDrivenLoop();
  }

  protected runMainThreadLoop(): void {
    hs_native_roku(`
    context = m.createMainLoopContext(m.launchArgs)
    if context = invalid then return invalid
    m.configureLoop(context)
    print "[Hosanna mainThread] app initialized on Main; entering direct tick loop"

    while true
        msg = wait(1, context.port)
        if msg <> invalid
            if m.processMainLoopMessage(msg, context, type(msg)) then return invalid
        end if
        hs_app_tick()
    end while
    `);
  }

  protected runEventDrivenLoop(): void {
    hs_native_roku(`
    context = m.createMainLoopContext(m.launchArgs)
    if context = invalid then return invalid
    m.configureLoop(context)

    while true
        msg = wait(1, context.port)
        if msg <> invalid
            msgType = type(msg)
            if m.processMainLoopMessage(msg, context, msgType) then
                return invalid
            end if
        end if

        context.scene.callFunc("hs_app_tick")
    end while
    `);
  }

  protected runTimerDrivenLoop(): void {
    hs_native_roku(`
    context = m.createMainLoopContext(m.launchArgs)
    if context = invalid then return invalid

    context.renderFrameTimer = CreateObject("roSGNode", "Timer")
    context.renderFrameTimer.duration = 0.016
    context.renderFrameTimer.repeat = true
    context.renderFrameTimer.observeField("fire", context.port)

    m.configureLoop(context)
    context.renderFrameTimer.control = "start"

    while true
        msg = wait(0, context.port)
        if msg <> invalid
            msgType = type(msg)
            if msgType = "roSGNodeEvent" and msg.getField() = "fire"
                if context.renderFrameTimer <> invalid
                    if context.sceneClockTimer <> invalid
                        context.scene.hsMainClock = true
                    else
                        context.scene.callFunc("hs_app_tick")
                    end if
                end if
            else if m.processMainLoopMessage(msg, context, msgType)
                return invalid
            end if
        end if
    end while
    `);
  }

  protected configureLoop(context: RokuMainLoopContext): void {
    hs_native_roku('return invalid');
  }

  protected onUnknownEvent(msg: object, context: RokuMainLoopContext, msgType: string): boolean {
    hs_native_roku('return false');
    return false;
  }

  protected createMainLoopContext(launchArgs: object): RokuMainLoopContext | undefined {
    let mainThread = false;
    if (__ROKU_RENDER_LOOP_MAIN_THREAD__) {
      mainThread = true;
    }
    hs_native_roku(`
    m.lib = invalid
    ? "Hello, From Hosanna-UI"
    ? "Starting the app"

    screen = CreateObject("roSGScreen")
    if screen = invalid
        print "No screen! - Running in unit test: Not starting app"
        return invalid
    end if

    port = CreateObject("roMessagePort")
    m.port = port
    screen.setMessagePort(port)

    sceneType = "HosannaApp"
    if mainThread then sceneType = "HosannaMainThreadScene"
    scene = screen.CreateScene(sceneType)
    if scene = invalid
        print "Failed to create scene '"; sceneType; "'"
        return invalid
    end if

    screen.show()

    scene.setFocus(true)
    ' The Scene can select its own clock during synchronous application startup.
    scene.observeField("mainCommand", port)
    if mainThread
        aa = GetGlobalAA()
        aa.top = scene
        aa.global = screen.getGlobalNode()
        aa.__hs_main_thread_port = port
        scene.observeField("keyPressInfo", port)
        scene.observeField("systemEvent", port)
        hosanna_app_init(launchArgs)
    else
        scene.callFunc("hosanna_app_init", launchArgs)
    end if

    tts = CreateObject("roTextToSpeech")
    tts.setMessagePort(port)

    inputObject = CreateObject("roInput")
    inputObject.setMessagePort(port)

    deviceInfo = CreateObject("roDeviceInfo")
    deviceInfo.setMessagePort(port)
    deviceInfo.EnableAudioGuideChangedEvent(true)
    deviceInfo.EnableLinkStatusEvent(true)
    deviceInfo.EnableInternetStatusEvent(true)
    memoryMonitor = m.subscribeToLowMemoryEvent(deviceInfo, port)
    if memoryMonitor <> invalid and FindMemberFunction(memoryMonitor, "GetMemoryLimitPercent") <> invalid
        m.reportAppMemoryUsage(memoryMonitor.GetMemoryLimitPercent(), scene)
    end if

    m.reportChannelMemoryStats()

    m.mainLoopContext = {
        screen: screen,
        scene: scene,
        port: port,
        textToSpeech: tts,
        inputObject: inputObject,
        deviceInfo: deviceInfo,
        memoryMonitor: memoryMonitor
    }
    return m.mainLoopContext
    `);
    return undefined;
  }

  protected processMainLoopMessage(msg: object, context: RokuMainLoopContext, msgType: string): boolean {
    if (__ROKU_RENDER_LOOP_MAIN_THREAD__) {
      hs_native_roku(`
      if msgType = "roSGNodeEvent"
          field = msg.getField()
          node = msg.getRoSGNode()
          if node.isSameNode(context.scene)
              if field = "keyPressInfo"
                  inputManager = GetGlobalAA().HS_RokuGlobalInputManager
                  if inputManager <> invalid
                      keyInfo = msg.getData()
                      inputManager.onKeyEvent(keyInfo.key, keyInfo.press)
                  end if
                  return false
              else if field = "systemEvent"
                  hs_onSystemEvent(msg.getData())
                  return false
              end if
          end if
          if node.__oid <> invalid
              observers = GetGlobalAA().__hs_nodeFieldObservers[node.__oid + "__" + field]
              if observers <> invalid
                  hs_core_observer_observeFieldCallback(msg)
                  return false
              end if
          end if
      end if
      `);
    }
    hs_native_roku(`
    if msgType = "roSGScreenEvent" and msg.isScreenClosed()
        return true

    else if msgType = "roSGNodeEvent" and msg.getField() = "mainCommand"
        return m.processMainCommand(msg.getData())

    else if msgType = "roInputEvent"
        m.handleInputEvent(msg, context.scene)

    else if msgType = "roTextToSpeechEvent"
        m.handleTextToSpeechEvent(msg, context.scene)

    else if msgType = "roDeviceInfoEvent"
        m.handleDeviceInfoEvent(msg, context.scene)

    else if msgType = "roAppMemoryNotificationEvent" or msgType = "roAppMemoryMonitorEvent"
        m.handleAppMemoryNotificationEvent(msg, context.scene)

    else
        if not m.onUnknownEvent(msg, context, msgType)
            print "Unhandled message type: "; msgType
        end if
    end if

    return false
    `);
    return false;
  }

  private parkMainTimer(context: RokuMainLoopContext): void {
    hs_native_roku(`
    context.renderFrameTimer.control = "stop"
    context.renderFrameTimer.unobserveField("fire")
    context.renderFrameTimer = invalid
    context.scene.hsMainClock = false
    `);
  }

  protected processMainCommand(command: object): boolean {
    hs_native_roku(`
    if type(command) <> "roAssociativeArray"
        print "Invalid command received: " + command.ToStr()
        return false
    end if

    if command.command = "ExitApp"
        return true
    else if command.command = "RefreshAudioGuide"
        m.refreshAudioGuide()
    else if command.command = "UseSceneClock"
        context = m.mainLoopContext
        if context <> invalid
            if context.renderFrameTimer <> invalid
                context.sceneClockTimer = context.renderFrameTimer
                m.parkMainTimer(context)
            else if context.sceneClockTimer <> invalid
                ' The clock can restart while Main is already parked.
                context.scene.hsMainClock = false
            end if
        end if
    else if command.command = "SetSceneClockActive"
        context = m.mainLoopContext
        if context <> invalid and context.sceneClockTimer <> invalid
            if command.active = true and context.renderFrameTimer = invalid
                context.renderFrameTimer = context.sceneClockTimer
                context.renderFrameTimer.observeField("fire", context.port)
                context.renderFrameTimer.control = "start"
            else if command.active = false and context.renderFrameTimer <> invalid
                m.parkMainTimer(context)
            end if
        end if
    else
        print "Unknown command: " + command.command
    end if

    return false
    `);
    return false;
  }

  private refreshAudioGuide(): void {
    hs_native_roku(`
    context = m.mainLoopContext
    if context = invalid then return invalid

    enabled = context.deviceInfo.IsAudioGuideEnabled()
    if enabled
        m.rebindTextToSpeechEvents(context)
    end if

    ' Sync the screen reader only after the new listener can receive completions.
    m.dispatchSystemEvent(context.scene, {
        type: "roDeviceInfoEvent",
        data: { audioGuideEnabled: enabled }
    })
    `);
  }

  private rebindTextToSpeechEvents(context: RokuMainLoopContext): void {
    hs_native_roku(`
    context.textToSpeech = CreateObject("roTextToSpeech")
    context.textToSpeech.SetMessagePort(context.port)
    `);
  }

  protected handleInputEvent(msg: object, scene: object): void {
    hs_native_roku(`
    info = msg.getInfo()
    if info <> invalid and info.rale = invalid
        event = {
            type: type(msg)
            data: info
        }
        response = m.dispatchSystemEvent(scene, event)
        if response <> invalid
            msg.eventResponse(response)
        end if
    end if
    `);
  }

  protected handleTextToSpeechEvent(msg: object, scene: object): void {
    hs_native_roku(`
    eventCode = msg.getData()
    info = msg.getInfo()
    print "TTS event received. Code: "; eventCode
    print "TTS Info: "; info

    if info = invalid
        data = {
            eventType: eventCode
        }
    else
        data = {
            eventType: eventCode,
            id: info.id,
            enabled: info.enabled,
            language: info.language,
            voice: info.voice,
            rate: info.rate,
            volume: info.volume
        }
    end if

    event = {
        type: "roTextToSpeechEvent",
        data: data
    }
    m.dispatchSystemEvent(scene, event)
    `);
  }

  protected handleDeviceInfoEvent(msg: object, scene: object): void {
    hs_native_roku(`
    info = msg.getInfo()
    if info = invalid then
        print "DeviceInfoEvent: info is invalid"
        return invalid
    end if

    context = m.mainLoopContext
    if context <> invalid and info.audioGuideEnabled = true
        ' Roku may stop sending speech completion events when Audio Guide is enabled after launch.
        m.rebindTextToSpeechEvents(context)
    end if

    data = {}

    for each key in info
        value = info[key]
        if value <> invalid
            data[key] = value
        end if
    end for

    if data.generalMemoryLevel <> invalid
        if data.eventType = invalid then data.eventType = "lowGeneralMemory"
        data.memoryPressureSource = "roku-general-memory"
        data.memoryPressureScope = "system"
        data.nativeMemoryLevel = data.generalMemoryLevel
        data.simulated = false
    end if

    event = {
        type: "roDeviceInfoEvent",
        data: data
    }
    print "DeviceInfoEvent: "; data
    m.dispatchSystemEvent(scene, event)
    `);
  }

  protected handleAppMemoryNotificationEvent(msg: object, scene: object): void {
    hs_native_roku(`
    info = msg.GetInfo()
    if info = invalid
        print "AppMemoryNotificationEvent: info is invalid"
        return invalid
    end if

    m.reportAppMemoryUsage(info.memoryUsagePercent, scene)
    `);
  }

  protected reportAppMemoryUsage(usagePercent: number, scene: object): void {
    hs_native_roku(`
    usageType = type(usagePercent)
    if usageType <> "Integer" and usageType <> "LongInteger" and usageType <> "Float" and usageType <> "Double"
        print "AppMemoryNotificationEvent: memoryUsagePercent is invalid"
        return invalid
    end if

    memoryLevel = "Normal"
    if usagePercent >= 95
        memoryLevel = "Critical"
    else if usagePercent >= 80
        memoryLevel = "Low"
    end if

    event = {
        type: "roDeviceInfoEvent",
        data: {
            eventType: "lowGeneralMemory",
            generalMemoryLevel: memoryLevel,
            memoryPressureSource: "roku-app-memory",
            memoryPressureScope: "application",
            memoryUsagePercent: usagePercent,
            nativeMemoryLevel: usagePercent,
            simulated: false
        }
    }
    m.dispatchSystemEvent(scene, event)
    `);
  }

  protected dispatchSystemEvent(scene: object, event: object): object | undefined {
    if (__ROKU_RENDER_LOOP_MAIN_THREAD__) {
      hs_native_roku('return hs_onSystemEvent(event)');
    }
    hs_native_roku('return scene.callFunc("hs_onSystemEvent", event)');
    return undefined;
  }

  protected reportChannelMemoryStats(): void {
    hs_native_roku(`
    ? " Reporting Channel Memory Stats"
    ? "---------------------------------"
    memoryMonitor = CreateObject("roAppMemoryMonitor")
    if memoryMonitor <> invalid
        if FindMemberFunction(memoryMonitor, "GetChannelAvailableMemory") <> invalid then
            availableMemory = memoryMonitor.GetChannelAvailableMemory()
            print "Available Channel Memory: "; availableMemory
        else
            print "GetChannelAvailableMemory not found in roAppMemoryMonitor"
        end if

        if FindMemberFunction(memoryMonitor, "GetChannelMemoryLimit") <> invalid then
            totalMemory = memoryMonitor.GetChannelMemoryLimit()
            print "Total Channel Memory: "; totalMemory
        else
            print "GetChannelTotalMemory not found in roAppMemoryMonitor"
        end if
    else
        print "Failed to create roAppMemoryMonitor"
    end if
    ? "---------------------------------"
    ? "Channel Memory Stats Reported"
    `);
  }

  protected subscribeToLowMemoryEvent(deviceInfo: object, port: object): object | undefined {
    hs_native_roku(`
    ? " Subscribing to low memory event"

    memoryMonitor = CreateObject("roAppMemoryMonitor")
    isEventListenerEnabled = false
    if memoryMonitor <> invalid and FindMemberFunction(memoryMonitor, "EnableMemoryWarningEvent") <> invalid then
        ? " This device supports roAppMemoryMonitor. Using that"

        memoryMonitor.setMessagePort(port)
        isEventListenerEnabled = memoryMonitor.EnableMemoryWarningEvent(true)
        ? " Subscribed to memory warning event"
    end if

    if not isEventListenerEnabled
        ? " This device does not support roAppMemoryMonitor. Going to use roDeviceInfo, instead"
        if deviceInfo <> invalid and FindMemberFunction(deviceInfo, "EnableLowGeneralMemoryEvent") <> invalid then
            ? "Subscribing to low general memory event"
            deviceInfo.EnableLowGeneralMemoryEvent(true)
        else
            print "Failed to subscribe to low general memory event"
        end if
        memoryMonitor = invalid
    end if

    return memoryMonitor
    `);
    return undefined;
  }
}
