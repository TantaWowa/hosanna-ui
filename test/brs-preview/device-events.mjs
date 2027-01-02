import { strict as assert } from 'node:assert';
import { strToU8, zipSync } from 'fflate';

// The registration results and discovery names come from an Ultra 4850X,
// OS 16.0.4. Changes after Main starts waiting are local simulator commands.
const checkMember = `sub checkMember(obj, name, expected)
  if type(FindMemberFunction(obj, name)) <> expected then throw name
end sub`;

const main = `sub Main()
  guide = CreateObject("roAudioGuide")
  speech = CreateObject("roTextToSpeech")
  device = CreateObject("roDeviceInfo")
  hdmi = CreateObject("roHdmiStatus")
  if not hdmi.IsConnected() or not device.IsHDMIConnected() then throw "initial HDMI"
  monitor = CreateObject("roAppMemoryMonitor")
  checkMember(guide, "sAy", "ifAudioGuide")
  checkMember(guide, "SetMessagePort", "Invalid")
  checkMember(speech, "SetMessagePort", "ifTextToSpeech")
  checkMember(speech, "GetVoice", "ifTextToSpeech")
  checkMember(device, "EnableAudioGuideChangedEvent", "ifDeviceInfo")
  checkMember(device, "EnableMemoryWarningEvent", "Invalid")
  checkMember(monitor, "SetMessagePort", "ifSetMessagePort")
  checkMember(monitor, "GetMessagePort", "ifGetMessagePort")
  checkMember(monitor, "EnableMemoryWarningEvent", "ifAppMemoryMonitor")
  checkMember(monitor, "GetMemoryUsagePercent", "Invalid")
  if device.IsAudioGuideEnabled() or speech.IsEnabled() then throw "initial state"
  if type(guide) <> "roAudioGuide" or type(speech) <> "roTextToSpeech" then throw "speech objects"
  if type(device) <> "roDeviceInfo" or type(monitor) <> "roAppMemoryMonitor" then throw "device objects"
  if type(speech.GetRate()) <> "Integer" or type(speech.GetVolume()) <> "Integer" then throw "speech settings"
  if type(speech.GetVoice()) <> "String" or type(speech.GetAvailableVoices()) <> "roList" then throw "voice"
  if speech.GetAvailableVoices().count() <> 0 then throw "host voice"
  if device.EnableAudioGuideChangedEvent(true) or device.EnableInternetStatusEvent(false) then throw "no port"
  if not monitor.EnableMemoryWarningEvent(true) then throw "unbound monitor"
  port = CreateObject("roMessagePort")
  speech.SetMessagePort(port)
  input = CreateObject("roInput")
  input.SetMessagePort(port)
  device.SetMessagePort(port)
  first = port.GetMessage()
  checkMember(first, "GetInfo", "ifroDeviceInfoEvent")
  if type(first) <> "roDeviceInfoEvent" or type(first.getInfo().Mute) <> "roBoolean" then throw "snapshot"
  if type(first.getInfo().Mode) <> "roString" then throw "mode"
  if not device.EnableAudioGuideChangedEvent(true) or not device.EnableLinkStatusEvent(true) then throw "mask"
  if not device.EnableInternetStatusEvent(true) or not device.EnableInternetStatusEvent(true) then throw "enable"
  initial = port.GetMessage()
  if initial.GetInfo().internetStatus <> device.GetInternetStatus() then throw "initial internet"
  if not device.EnableLowGeneralMemoryEvent(true) then throw "fallback"
  monitor.SetMessagePort(port)
  if not monitor.EnableMemoryWarningEvent(true) then throw "monitor"
  if type(monitor.GetMemoryLimitPercent()) <> "Integer" then throw "percent"
  if type(monitor.GetChannelAvailableMemory()) <> "Integer" then throw "bytes"
  if type(monitor.GetChannelMemoryLimit().maxForegroundMemory) <> "roInt" then throw "limit"
  if port.PeekMessage() <> invalid then throw "unexpected initial event"
  print "ready"
  link = wait(0,port)
  if type(link) <> "roInputEvent" or not link.isInput() then throw "deep link"
  if link.getInfo().contentId <> "A" or link.getInfo().mediaType <> "movie" then throw "link parameters"
  change = wait(0,port).GetInfo()
  if not change.audioGuideEnabled or not speech.IsEnabled() then throw "guide"
  if hdmi.IsConnected() or device.IsHDMIConnected() or device.GetModelType() <> "TV" then throw "local display"
  if not change.simulated then throw "host data"
  if wait(0,port).GetInfo().internetStatus <> false then throw "internet"
  if wait(0,port).GetInfo().linkStatus <> false then throw "link"
  if device.GetInternetStatus() or device.GetLinkStatus() then throw "offline"
  warning = wait(0,port)
  if type(warning) <> "roDeviceInfoEvent" or warning.GetInfo().generalMemoryLevel <> "Low" then throw "general"
  app = wait(0,port)
  if type(app) <> "roAppMemoryNotificationEvent" or app.GetInfo().memoryUsagePercent <> 81 then throw "app"
  if not app.GetInfo().simulated or device.GetGeneralMemoryLevel() <> "Low" then throw "local trigger"
  if not device.EnableAudioGuideChangedEvent(false) or not device.EnableLinkStatusEvent(false) then throw "disable"
  if not device.EnableInternetStatusEvent(false) or not monitor.EnableMemoryWarningEvent(false) then throw "off"
  nextPort = CreateObject("roMessagePort")
  device.SetMessagePort(nextPort)
  if type(nextPort.GetMessage()) <> "roDeviceInfoEvent" then throw "rebind"
  print "disabled"
  if wait(0,nextPort).GetInfo().generalMemoryLevel <> "Critical" then throw "fallback delivery"
  if device.IsAudioGuideEnabled() or not device.GetLinkStatus() then throw "disabled getters"
  if nextPort.GetMessage() <> invalid or port.GetMessage() <> invalid then throw "duplicate or stale"
  device.SetMessagePort(invalid)
  if device.EnableInternetStatusEvent(true) then throw "disconnected"
  speech.SetMessagePort(invalid)
  if speech.GetMessagePort() <> invalid then throw "speech port"
  other = CreateObject("roDeviceInfo")
  other.SetMessagePort(port)
  if type(port.GetMessage()) <> "roDeviceInfoEvent" then throw "second snapshot"
  other.EnableLowGeneralMemoryEvent(true)
  print "detached"
  if wait(0,port).GetInfo().generalMemoryLevel <> "Low" then throw "independent handle"
  if nextPort.GetMessage() <> invalid then throw "leaked after detach"
  other.EnableInternetStatusEvent(true)
  if port.GetMessage().GetInfo().internetStatus <> true then throw "new mask"
  print "no pressure"
  if wait(0,port).GetInfo().internetStatus <> false then throw "late internet"
  if monitor.EnableMemoryWarningEvent(true) or other.EnableLowGeneralMemoryEvent(true) then throw "unsupported"
  if port.PeekMessage() <> invalid then throw "unsupported event"
  print "done"
end sub
${checkMember}`;

export async function checkDeviceEvents(check) {
  await check('device-events.brs', main, async (page, logs) => {
    const send = (...commands) =>
      page.evaluate(inputs => {
        for (const detail of inputs)
          window.dispatchEvent(new CustomEvent('hosanna:device-emulation-command', { detail }));
      }, commands);
    const step = async line => {
      if (!logs.includes(line)) await page.waitForEvent('console', message => message.text() === line);
      assert.equal(logs.at(-1), line);
    };
    const changes = screenReaderEnabled => ({
      type: 'patch',
      patch: {
        identity: { modelType: screenReaderEnabled ? 'TV' : 'STB' },
        runtime: {
          output: { hdmiConnected: !screenReaderEnabled },
          accessibility: { screenReaderEnabled },
          network: {
            connected: !screenReaderEnabled,
            linkStatus: !screenReaderEnabled,
            internetReachable: !screenReaderEnabled,
          },
          memory: { usagePercent: 81 },
        },
      },
    });
    const pressure = level => ({ type: 'trigger', trigger: { type: 'memoryPressure', level } });
    await step('ready');
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await send({ type: 'trigger', trigger: { type: 'deepLink', url: 'example', mediaType: 'movie', contentId: 'A' } });
    await send({ type: 'patch', patch: { unexpected: true } }, changes(true), changes(true), pressure('Low'));
    await step('disabled');
    await send(changes(false), pressure('Critical'));
    await step('detached');
    await send(pressure('Low'));
    await step('no pressure');
    await send(
      { type: 'patch', patch: { capabilities: { memoryPressure: false } } },
      pressure('Critical'),
      changes(true)
    );
    await step('done');
    assert.deepEqual(logs, ['ready', 'disabled', 'detached', 'no pressure', 'done']);
  });

  await check(
    'device-preset.brs',
    `sub Main()
      device = CreateObject("roDeviceInfo")
      ui = device.GetUIResolution()
      print ui.name + " " + device.GetVideoMode()
    end sub`,
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      const url = new URL(page.url());
      url.searchParams.set('device', 'rokuhd');
      await page.goto(url.toString(), { waitUntil: 'networkidle' });
      assert.deepEqual(logs, ['FHD 1080p', 'HD 720p']);
    }
  );

  await check(
    'warm-input.zip',
    // Ultra 4850X, OS 16.0.4: one input per bound handle, even after a
    // repeated bind. Inputs sent during detachment are never replayed.
    zipSync({
      'source/main.brs': strToU8(`sub Main(launch)
        if launch.id <> "Edge" then throw "launch"
        screen = CreateObject("roSGScreen")
        a = CreateObject("roMessagePort")
        b = CreateObject("roMessagePort")
        source = CreateObject("roInput")
        source.setMessagePort(a)
        source.setMessagePort(a)
        checkMember(source,"SetMessagePort","ifInput")
        checkMember(source,"GetMessagePort","ifInput")
        scene = screen.createScene("InputScene")
        screen.show()
        if a.peekMessage() <> invalid then throw "launch was replayed"
        print "waiting"
        event = wait(0,a)
        checkMember(event,"IsInput","ifroInputEvent")
        checkMember(event,"GetInfo","ifroInputEvent")
        info = event.getInfo()
        if info.contentId <> "First" or info.note <> "Two words" or type(info.note) <> "roString" then throw "payload"
        if info.displayMode <> "1080p" or info.source_ip_addr <> "127.0.0.1" then throw "profile"
        info.note = "edited"
        if event.getInfo().note <> "edited" then throw "event identity"
        scene.request = info.contentId
        source.setMessagePort(b)
        print "moved"
        if wait(0,b).getInfo().contentId <> "Second" then throw "second"
        source.setMessagePort(invalid)
        print "detached"
        sleep(100)
        source.setMessagePort(a)
        print "rebound"
        if wait(0,a).getInfo().contentId <> "Fourth" then throw "duplicate or stale"
        if a.peekMessage() <> invalid or b.peekMessage() <> invalid then throw "extra"
        screen.close()
        if source.getMessagePort() <> invalid then throw "screen retained input"
        print "closed"
      end sub
      ${checkMember}`),
      'components/InputScene.xml': strToU8(`<component name="InputScene" extends="Scene">
        <interface><field id="request" type="string" onChange="start"/></interface>
        <children><Timer id="timer" duration="0.12" repeat="false"/></children>
        <script type="text/brightscript"><![CDATA[
          sub init()
            m.job = CreateObject("roSGNode","InputTask")
            m.job.observeField("result","done")
            m.timer = m.top.findNode("timer")
            m.timer.observeField("fire","tick")
          end sub
          sub start()
            m.job.request = m.top.request
            m.job.control = "RUN"
          end sub
          sub done(event)
            print "result " + event.getData()
            m.timer.control = "START"
          end sub
          sub tick()
            print "tick " + m.job.result
          end sub
        ]]></script>
      </component>`),
      'components/InputTask.xml': strToU8(`<component name="InputTask" extends="Task">
        <interface><field id="request" type="string"/><field id="result" type="string"/></interface>
        <script type="text/brightscript"><![CDATA[
          sub init()
            m.top.functionName = "work"
          end sub
          sub work()
            sleep(45)
            m.top.result = m.top.request
          end sub
        ]]></script>
      </component>`),
    }),
    async (page, logs) => {
      const input = contentId => page.evaluate(value => {
        const trigger = { type: 'input', parameters: { contentId: value, note: 'Two words' } };
        window.dispatchEvent(new CustomEvent('hosanna:device-emulation-command', { detail: { type: 'trigger', trigger } }));
      }, contentId);
      await page.clock.runFor(100);
      assert.deepEqual(logs, ['waiting']);
      await input('First');
      await page.clock.runFor(300);
      assert.deepEqual(logs, ['waiting', 'moved', 'result First', 'tick First']);
      await input('Second');
      await page.clock.runFor(40);
      assert.equal(logs.at(-1), 'detached');
      await input('Third');
      await page.clock.runFor(140);
      assert.equal(logs.at(-1), 'rebound');
      await input('Fourth');
      await page.clock.runFor(50);
      assert.equal(logs.at(-1), 'closed');
    },
    true
  );

  await check(
    'subscription-lifetime.zip',
    zipSync({
      'source/main.brs': strToU8(`sub Main()
        screen = CreateObject("roSGScreen")
        port = CreateObject("roMessagePort")
        device = CreateObject("roDeviceInfo")
        device.SetMessagePort(port)
        device.EnableAudioGuideChangedEvent(true)
        if type(port.GetMessage()) <> "roDeviceInfoEvent" then throw "initial"
        worker = CreateObject("roSGNode", "RegisterTask")
        worker.observeField("ready", port)
        worker.control = "RUN"
        if not wait(0,port).getData() then throw "not ready"
        if not worker.callFunc("attached") then throw "missing Task port"
        worker.control = "STOP"
        if worker.callFunc("attached") then throw "stale Task port"
        if device.GetMessagePort() = invalid then throw "lost Main port"
        screen.close()
        if device.GetMessagePort() <> invalid then throw "stale screen port"
        print "closed"
      end sub`),
      'components/RegisterTask.xml': strToU8(`<component name="RegisterTask" extends="Task">
        <interface><field id="ready" type="boolean"/><function name="attached"/></interface>
        <script type="text/brightscript"><![CDATA[
          sub init()
            m.top.functionName = "subscribe"
            m.monitor = CreateObject("roAppMemoryMonitor")
            m.input = CreateObject("roInput")
          end sub
          sub subscribe()
            port = CreateObject("roMessagePort")
            m.monitor.SetMessagePort(port)
            m.input.SetMessagePort(port)
            m.top.ready = m.monitor.EnableMemoryWarningEvent(true)
            wait(0, port)
          end sub
          function attached()
            if (m.monitor.GetMessagePort() = invalid) <> (m.input.GetMessagePort() = invalid) then throw "input lifetime"
            return m.monitor.GetMessagePort() <> invalid
          end function
        ]]></script>
      </component>`),
    }),
    async (page, logs) => {
      await page.clock.runFor(150);
      assert.deepEqual(logs, ['closed']);
    },
    true
  );
}
