import { strict as assert } from 'node:assert';
import { strToU8, zipSync } from 'fflate';
import { debug } from './breakpoints.mjs';

// Unmodified upstream packages run separately in conformance/tasks.node-test.mjs.
// These self-contained cases also run without a reference checkout.
export async function checkTasks(check, sceneCheck) {
  await checkRun(check, sceneCheck);
  await sceneCheck(
    'task-lifecycle',
    '<Label id="status" text="start"><Font role="font" uri="font:SystemFontFile" size="22" /></Label>',
    `sub init()
      m.label = m.top.findNode("status")
      if m.label.font.subtype() <> "Font" or m.label.font.size <> 22 then throw "font role"
      if m.label.font.uri <> "font:SystemFontFile" then throw "font URI"
      m.worker = createObject("roSGNode","Worker")
      w = m.worker
      if w.control <> "init" or w.state <> "init" or w.focusable then throw "Task defaults"
      if not w.isSubtype("TaskNode") or w.parentSubtype("TaskNode") <> "Node" then throw "Task hierarchy"
      w.observeField("state","changed")
      w.observeField("control","changed")
      w.observeField("result","changed")
      w.observeField("ready","cancel")
      m.initialPort = w.callFunc("initialPort")
      w.runNo = 1
      w.control = "RUN"
      w.control = "run"
      w.request = 7
    end sub
    sub cancel()
      m.worker.control = "stop"
    end sub
    sub changed(event)
      w = m.worker
      if w.state <> w.control then throw "inconsistent transition"
      print "task " + event.getField() + " " + event.getData().toStr()
      if event.getField() = "result" then m.label.text = "result " + w.result.toStr()
    end sub
    function onKeyEvent(key,press)
      if not press or key <> "OK" then return false
      w = m.worker
      if w.state = "run" then w.control = "STOP"
      w.request = w.request + 1
      if m.initialPort.getMessage() <> invalid then throw "init port retained"
      w.runNo++
      w.control = "RUN"
      return true
    end function`,
    async (page, logs) => {
      const events = () => logs.filter(line => line.startsWith('task '));
      const run = ['task state run', 'task control run'];
      const stop = ['task state stop', 'task control stop'];
      await page.getByText('start').waitFor();
      assert.equal(await page.getByText('start').evaluate(node => getComputedStyle(node).fontSize), '22px');
      await page.clock.runFor(80);
      const first = [...run, 'task result 1', ...stop];
      assert.deepEqual(events(), first);
      await page.keyboard.press('Enter');
      await page.clock.runFor(60);
      assert.deepEqual(events(), [...first, ...run]);
      await page.keyboard.press('Enter');
      await page.clock.runFor(300);
      assert.deepEqual(events(), [...first, ...run, ...stop, ...run, 'task result 3', ...stop]);
      await page.getByText('result 3').waitFor();
      await page.keyboard.press('Enter');
      await page.clock.runFor(100);
      assert.deepEqual(events().slice(-4), [...run, ...stop]);
      await page.getByText('result 3').waitFor();
    },
    {
      controlClock: true,
      files: {
        'components/Worker.xml': strToU8(`<component name="Worker" extends="Task">
          <interface>
            <function name="initialPort"/>
            <field id="runNo" type="integer"/>
            <field id="ready" type="boolean"/>
            <field id="request" type="integer"/>
            <field id="result" type="integer" onChange="inspectRender"/>
          </interface>
          <script type="text/brightscript"><![CDATA[
            sub init()
              m.top.functionName = "work"
              m.port = createObject("roMessagePort")
              if not m.top.observeFieldScopedEx("request",m.port,["runNo"]) then throw "init registration"
              m.list = [m.global]
              m.cache = { nested: m.list, values: [7&, 2.0, 4.0#] }
              m.cache.self = m.cache
              m.count = 0
            end sub
            function initialPort()
              return m.port
            end function
            sub leaked()
              throw "Task observer retained"
            end sub
            sub inspectRender()
              if m.count <> 0 or m.port <> invalid or m.list.count() <> 1 then throw "run leaked"
            end sub
            sub inspectRun()
              if GetGlobalAA().count <> 1 then throw "wrong run scope"
              if not m.cache.self.nested[0].isSameNode(m.global) then throw "lost node"
              if m.cache.nested.count() <> 2 then throw "lost alias"
              values = m.cache.self.values
              if type(values[0]) <> "LongInteger" or type(values[1],3) <> "Float" or type(values[2],3) <> "Double" then throw "lost numeric types"
              values[0] = 2
            end sub
            sub work()
              n = m.top.runNo
              m.top.observeFieldScoped("runNo","leaked")
              m.count++
              m.list.push(m.top)
              inspectRun()
              if n = 1
                event = wait(0,m.port)
                if event.getInfo().runNo <> 1 then throw "init metadata"
                if event.getData() <> 7 or not event.getRoSGNode().isSameNode(m.top) then throw "launch event"
              else if m.port <> invalid
                throw "replayed init port"
              end if
              if n = 2 or n = 3
                port = createObject("roMessagePort")
                if FindMemberFunction(m.top, "observeFieldScopedEx") = invalid then throw "missing member"
                if not m.top.observeFieldScopedEx("request",port,["runNo"]) then throw "run registration"
                if n = 2 then sleep(180)
                m.top.request = 30
                evt = wait(0,port)
                if evt.getData() <> 30 or evt.getInfo().runNo <> 3 then throw "stale event"
              end if
              if n = 4 then m.top.ready = true
              m.top.result = n
            end sub
          ]]></script></component>`),
      },
    }
  );

  await check(
    'task-close.zip',
    zipSync({
      'source/main.brs': strToU8(`sub Main()
        for cycle = 1 to 3
          s = createObject("roSGScreen")
          port = createObject("roMessagePort")
          s.setMessagePort(port)
          g = s.getGlobalNode()
          if g.hasField("step") then throw "old global"
          g.addFields({step:0})
          scene = s.createScene("Watch")
          s.show()
          other = createObject("roMessagePort")
          g.observeField("step",other)
          sleep(40)
          g.step = cycle
          if other.getMessage().getData() <> cycle then throw "node event"
          sleep(40)
          s.close()
          s.close()
          g.step = 99
          if other.peekMessage() <> invalid or g.unobserveField("step") then throw "observer survived close"
          if not wait(100,port).isScreenClosed() then throw "missing close"
          if port.getMessage() <> invalid then throw "duplicate close"
          if cycle < 3 then sleep(20)
        end for
        sleep(300)
        print "cycles done"
      end sub`),
      'components/Watch.xml': strToU8(`<component name="Watch" extends="Scene">
        <script type="text/brightscript"><![CDATA[
          sub init()
            m.one = createObject("roSGNode","WatchTask")
            m.two = createObject("roSGNode","WatchTask")
            m.one.control = "RUN"
            m.two.control = "RUN"
          end sub
        ]]></script>
      </component>`),
      'components/WatchTask.xml': strToU8(`<component name="WatchTask" extends="Task">
        <script type="text/brightscript"><![CDATA[
          sub init()
            m.top.functionName = "work"
          end sub
          sub work()
            p = createObject("roMessagePort")
            m.global.observeFieldScoped("step",p)
            e = p.waitMessage(0)
            print "heard " + e.getData().toStr()
            sleep(160)
            print "late task"
          end sub
        ]]></script>
      </component>`),
    }),
    async (page, logs) => {
      await page.waitForSelector('body > div[style*="opacity: 1"]', { state: 'attached' });
      await page.clock.runFor(1000);
      assert.deepEqual(
        logs.filter(line => /^(heard |late |cycles )/.test(line)),
        ['heard 1', 'heard 1', 'heard 2', 'heard 2', 'heard 3', 'heard 3', 'cycles done']
      );
      assert.equal(await page.locator('body > div[style*="opacity: 1"]').count(), 0);
    },
    true
  );

  // Offline counterpart to set-port-invalid. The upstream source requests
  // device information via ECP. Only a local package file is used here.
  await check(
    'port-replacement.zip',
    zipSync({
      'reply.txt': strToU8('offline'),
      'source/main.brs': strToU8(`sub Main()
        oldPort = createObject("roMessagePort")
        newPort = createObject("roMessagePort")
        for each kind in ["roInput","roDeviceInfo","roAudioPlayer","roUrlTransfer"]
          obj = createObject(kind)
          for each bad in [invalid,m.unset,createObject("roInvalid"),1,"port",{},[],createObject("roTimespan")]
            obj.setMessagePort(oldPort)
            if type(obj.getMessagePort()) <> "roMessagePort" then throw "missing port"
            if kind = "roDeviceInfo"
              if type(oldPort.getMessage()) <> "roDeviceInfoEvent" then throw "missing output snapshot"
            end if
            obj.setMessagePort(bad)
            if obj.getMessagePort() <> invalid then throw "bad attachment"
          end for
        end for
        transfer = createObject("roUrlTransfer")
        transfer.setUrl("pkg:/reply.txt")
        transfer.setPort(oldPort)
        transfer.setPort(invalid)
        if not transfer.asyncGetToString() then throw "failed start"
        if wait(20,oldPort) <> invalid then throw "stale attachment"
        transfer.setPort(newPort)
        transfer.asyncGetToString()
        transfer.asyncCancel()
        if newPort.waitMessage(20) <> invalid then throw "cancelled transfer"
        transfer.asyncGetToString()
        e = wait(1,newPort)
        if type(e) <> "roUrlEvent" or e.getString() <> "offline" or e.getResponseCode() <> 200 then throw "offline event"
        s = createObject("roSGScreen")
        s.setMessagePort(oldPort)
        scene = s.createScene("Tick")
        s.show()
        checkTimer(scene,oldPort)
        replies = createObject("roMessagePort")
        scene.observeField("ticks",replies)
        if wait(1,replies) <> invalid then throw "consumed late event"
        if wait(80,replies) = invalid then throw "lost late event"
        s.setMessagePort(invalid)
        if s.getMessagePort() <> invalid then throw "attached"
        checkTimer(scene,oldPort)
        s.setMessagePort(newPort)
        checkTimer(scene,oldPort)
        checkTimer(scene,newPort)
        transfer.setPort(oldPort)
        transfer.asyncGetToString()
        s.close()
        sleep(30)
        if not newPort.getMessage().isScreenClosed() or oldPort.peekMessage() <> invalid then throw "wrong port"
        print "ports done"
      end sub
      sub checkTimer(scene,p)
        before = scene.ticks
        if wait(80,p) <> invalid or scene.ticks <= before then throw "timer stalled"
      end sub`),
      'components/Tick.xml': strToU8(`<component name="Tick" extends="Scene">
        <interface><field id="ticks" type="integer"/></interface>
        <script type="text/brightscript"><![CDATA[
          sub init()
            m.t = createObject("roSGNode","Timer")
            m.t.duration = 0.02
            m.t.repeat = true
            m.t.observeField("fire","tick")
            m.t.control = "start"
          end sub
          sub tick()
            m.top.ticks++
          end sub
        ]]></script>
      </component>`),
    }),
    async (page, logs) => {
      await page.clock.runFor(750);
      assert.ok(logs.includes('ports done'), logs.join('\n'));
    },
    true
  );
}

// Ultra 4850X, OS 16.0.4. String callbacks select the component's declaration.
// A direct Run(...) is the built-in even inside a space that declares Run.
async function checkRun(check, sceneCheck) {
  await sceneCheck(
    'run-callback',
    '<Label id="status"/>',
    `sub init()
  m.top.id = "scene"
  m.worker = createObject("roSGNode","Worker")
  m.worker.id = "task"
  m.worker.observeField("answer","showResult")
  m.timer = m.top.createChild("Timer")
  m.timer.duration = 0.05
  m.timer.observeField("fire","RUN")
  m.timer.control = "start"
end sub
sub ruN()
  m.worker.control = "run"
end sub
sub showResult()
  m.top.findNode("status").text = m.top.id + " received " + m.worker.answer
end sub`,
    async page => {
      await page.getByText('scene received task').waitFor();
      await debug(page, async (send, bind, paused) => {
        const scene = 'pkg:/components/ScopeScene.xml';
        const task = 'pkg:/components/worker.brs';
        const timer = await bind(scene, 13);
        const worker = await bind(task, 5);
        assert.ok(timer && worker);
        const first = await paused(() => page.reload({ waitUntil: 'commit' }), scene, 13, 'ruN', 'm.top.id', 'scene', 3);
        assert.deepEqual(first.hits, [timer]);
        const next = await paused(() => send('resume'), task, 5, 'Run', 'm.top.id', 'task', 3);
        assert.deepEqual(next.hits, [worker]);
        await send('resume');
        await first.done;
        await page.getByText('scene received task').waitFor();
      });
    },
    {
      debug: true,
      files: {
        'components/Worker.xml': strToU8(`<component name="Worker" extends="Task">
          <interface><field id="answer" type="string"/></interface>
          <script type="text/brightscript" uri="worker.brs"/>
        </component>`),
        'components/worker.brs': strToU8(`sub init()
  m.top.functionName = "rUN"
end sub
function Run()
  m.top.answer = m.top.id
end function`),
      },
    }
  );

  await assert.rejects(
    sceneCheck('run-invalid', '', 'sub run()\n  value = )\nend sub'),
    /Unexpected token '\)'[\s\S]*at run \(pkg:\/components\/ScopeScene\.xml:3:11\)/
  );
  await check('run.brs', `sub Main()
  try
    Run()
  catch e
    print e.number;" ";e.message
  end try
  try
    value = Run(invalid)
  catch e
    print e.number;" ";e.message
  end try
  print Run("pkg:/missing.brs")
  entry = {title:"method",run:readTitle}
  print entry.rUn()
end sub
sub run()
  throw "called the wrong function"
end sub
function readTitle()
  return m.title
end function`, async (page, logs) => {
    await page.waitForLoadState('networkidle');
    assert.deepEqual(logs.map(s => s.trim()), [
      '241 Wrong number of function parameters.',
      '24 Type Mismatch.',
      'Run() cannot load scripts dynamically in preview. Returning invalid.',
      'invalid',
      'method',
    ]);
  });
}
