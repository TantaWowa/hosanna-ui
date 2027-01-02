import { strict as assert } from 'node:assert';
import { strToU8, zipSync } from 'fflate';
import { debug } from './breakpoints.mjs';

// Ultra 4850X, OS 16.0.4, HD. A catch assigns the function local.
// The same AA and its original backtrace survive a second throw.
const source = `sub Main()
  packet = {message:"offline", number:42, code:"empty", name:"Error", data:{count:1}}
  failure = "old"
  try
    try
      Send(packet)
    catch failure
      failure.code = "changed"
      failure.data.count = 9
      throw failure
    end try
  catch outer
    print outer.message; " "; outer.name; " "; outer.number
    print type(outer.message); " "; type(outer.number); " "; type(outer.code)
  end try
  print type(failure); " "; type(outer); " "; packet.code; " "; packet.data.count
  print type(packet.backtrace); " "; packet.backtrace.count()
  for each frame in outer.backtrace
    print frame.filename; " "; frame.line_number; " "; type(frame.filename); " "; type(frame.line_number)
  end for
end sub
sub Send(packet)
  throw packet
end sub`;

// Both callbacks import the same raising function. Neither stack includes
// the script that started the Scene or wrote the observed field.
const callbacks = zipSync({
  'source/main.brs': strToU8(`sub Main()
  screen = CreateObject("roSGScreen")
  scene = screen.createScene("Context")
  screen.show()
end sub`),
  'components/Context.xml': strToU8(`<component name="Context" extends="Scene">
  <interface><field id="counter" type="integer"/></interface>
  <script uri="shared.brs"/>
  <script><![CDATA[
    sub init()
      m.top.observeField("counter","changed")
      m.top.counter = 2
      m.task = CreateObject("roSGNode","Job")
      m.task.control = "run"
    end sub
    sub changed()
      capture("observer")
    end sub
  ]]></script>
</component>`),
  'components/Job.xml': strToU8(`<component name="Job" extends="Task">
  <script uri="shared.brs"/>
  <script><![CDATA[
    sub init()
      m.top.functionName = "work"
    end sub
    sub work()
      sleep(10)
      capture("task")
    end sub
  ]]></script>
</component>`),
  'components/shared.brs': strToU8(`sub capture(tag)
  try
    raise(tag)
  catch problem
    print problem.message; " "; type(problem.message); " "; problem.number; " "; type(problem.number)
    print type(problem.name); " "; type(problem.stack); " "; type(problem.constructor)
    for each frame in problem.backtrace
      print frame.filename; " "; frame.line_number
    end for
  end try
end sub
sub raise(tag)
  throw tag
end sub`),
});

export async function checkExceptions(check) {
  for (const debugging of [false, true]) {
    await check('Rethrow.zip', zipSync({ 'source/main.brs': strToU8(source) }), async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.deepEqual(logs, [
        'offline Error  42',
        'roString roInteger roString',
        'roAssociativeArray roAssociativeArray changed  9',
        'roArray  2',
        'pkg:/source/main.brs  6 roString Integer',
        'pkg:/source/main.brs  23 roString Integer',
      ]);
      assert.equal(await page.locator('#brs-error').isVisible(), false);
      if (!debugging) return;
      await debug(page, async (send, bind, paused) => {
        const file = 'pkg:/source/main.brs';
        const id = await bind(file, 8);
        assert.ok(id);
        const hit = await paused(
          () => page.reload({ waitUntil: 'commit' }),
          file, 8, 'Main',
          '[failure===packet,failure.message,failure.backtrace[1].line_number]',
          [true, 'offline', 23]
        );
        assert.deepEqual(hit.hits, [id]);
        await send('resume');
        await hit.done;
      });
    }, false, undefined, debugging);

    // Ultra 4850X, OS 16.0.4. The oldest frame must still be the
    // original caller after 36 recursive calls in either compiler mode.
    await check('depth.brs', `sub Main()
  for each depth in [24, 36]
    try
      walkDown(depth)
    catch failure
      frames = failure.backtrace
      print frames.count(); " "; frames[0].filename; " "; frames[0].line_number; " "; frames[frames.count()-1].line_number
    end try
  end for
end sub
sub walkDown(depth as integer)
  if depth <= 0
    throw "test"
  end if
  walkDown(depth-1)
end sub`, async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.deepEqual(logs, [' 26 pkg:/depth.brs  4  13', ' 38 pkg:/depth.brs  4  13']);
    }, false, undefined, debugging);

    await check('Contexts.zip', callbacks, async (page, logs) => {
      await page.waitForLoadState('networkidle');
      const expected = (tag, start) => [
        tag + ' String  40 Integer',
        'Invalid Invalid Invalid',
        'pkg:/components/' + start,
        'pkg:/components/shared.brs  3',
        'pkg:/components/shared.brs  13',
      ];
      assert.deepEqual(logs, [...expected('observer', 'Context.xml  12'), ...expected('task', 'Job.xml  9')]);
      assert.equal(await page.locator('#brs-error').isVisible(), false);
    }, false, undefined, debugging);
  }

  await check('values.brs', `sub Main()
    values = [{}, {number:42}, {message:"", number:0}, 42, []]
    for each packet in values
      try
        throw packet
      catch problem
        print problem.number; " "; problem.message; " "; problem.backtrace[0].filename
      end try
    end for
    item = invalid
    try
      print item.id
    catch problem
      print problem.number; " "; type(problem.number); " "; problem.backtrace[0].line_number
    end try
  end sub`, async (page, logs) => {
    await page.waitForLoadState('networkidle');
    assert.deepEqual(logs, [
      ' 40 User-specified exception pkg:/values.brs',
      ' 42 UNKNOWN ERROR pkg:/values.brs',
      ' 0  pkg:/values.brs',
      ' 38 Thrown value neither string nor roAssociativeArray. pkg:/values.brs',
      ' 38 Thrown value does not support ifAssociativeArray. pkg:/values.brs',
      ' 236 Integer  12',
    ]);
  });
}
