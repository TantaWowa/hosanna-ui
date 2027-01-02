import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { debug } from './breakpoints.mjs';
import { compileWatch } from '../../packages/tools/dist/preview/compiler.js';

// Ultra 4850X, OS 16.0.4. A missing call, a skipped call and a call
// returning invalid can all print the same value. Check the counter too.
const cases = [
  ['gone?.name', '0 Invalid invalid'],
  ['gone?[bump()]', '0 Invalid invalid'],
  ['gone?(bump())', '0 Invalid invalid'],
  ['gone?.go?(bump())', '0 Invalid invalid'],
  ['gone?.go(bump())', '1 error 224'],
  ['gone.child?(bump())', '0 Invalid invalid'],
  ['gone?.child.name', '0 error 236'],
  ['gone?.child?.name', '0 Invalid invalid'],
  ['(gone?.child).name', '0 error 236'],
  ['gone?.child[bump()]', '1 error 231'],
  ['gone[pick()]?(bump())', '2 error 231'],
  ['gone?[pick()](bump())', '1 error 224'],
  ['item?.missing?(bump())', '0 Invalid invalid'],
  ['item?.missing(bump())', '0 error 244'],
  ['item.missing(bump())', '0 error 244'],
  ['item["bad"](bump())', '1 error 224'],
  ['item?.go?(bump())', '1 String outer1'],
  ['(item?.go)?(bump())', '1 String outer1'],
  ['item.child?.go?(bump())', '1 String inner1'],
  ['item.title?(bump())', '1 error 224'],
  ['item.title(1)', '0 error 224'],
  ['item.title(bump())', '1 error 224'],
  ['item?.missing(1)', '0 error 244'],
  ['item?.title?.missing?(bump())', '0 Invalid invalid'],
  ['item.blank?(bump())', '0 Invalid invalid'],
  ['item["blank"]?(bump())', '0 roInvalid invalid'],
  ['item?["count"]?()', '0 Invalid invalid'],
  ['zero?(bump())', '1 error 224'],
  ['no?(bump())', '1 error 224'],
  ['text?(bump())', '1 error 224'],
  ['unassigned?.name', '0 error 236'],
  ['unassigned?(bump())', '1 error 224'],
  ['n?.bad', '0 error 2'],
  ['n?[bump()]', '1 error 231'],
  ['item?[bump()]', '1 error 24'],
  ['text?.missing?(bump())', '0 Invalid invalid'],
  ['m.top?.missing?(bump())', '0 Invalid invalid'],
  ['m.top?["getField"]?("id")', '0 Invalid invalid'],
  ['named?(bump())', '1 String scope1'],
  ['holder?.say?(bump())', '1 String case1'],
  ['holder?["say"]?(bump())', '0 Invalid invalid'],
  ['holder?["Say"]?(bump())', '1 String case1'],
  ['item?.title', '0 roString outer'],
  ['item.title?.len()', '0 Integer 5'],
  ['item?[pick()]?(bump())', '21 String outer1'],
  ['selectItem(item)?[pick()]?(bump())', '321 String outer1'],
  ['selectItem(gone)?[pick()]?(bump())', '3 Invalid invalid'],
  ['fn?(bump())', '1 String scope1'],
  ['arr?[bump()]', '1 roString b'],
  ['arr?[4]', '0 Invalid invalid'],
  ['arr.count?()', '0 Integer 2'],
  ['arr?.count?()', '0 Integer 2'],
  ['arr?["count"]?()', '0 error 232'],
  ['arr?[0]?(bump())', '1 String scope1'],
  ['gone.name', '0 error 236'],
  ['gone[bump()]', '1 error 231'],
  ['gone(bump())', '1 error 224'],
  ['item?.go?(change(item))', '1 String outer1'],
  ['item?.go?(bump())', '1 String outernew1'],
];

const functions = `function named(n) as string
  return m.title+n.toStr()
end function
function pick()
  m.calls=m.calls*10+2
  return "go"
end function
function selectItem(item)
  m.calls=m.calls*10+3
  return item
end function
function bump()
  m.calls=m.calls*10+1
  return 1
end function
function change(item)
  item.go=function(n)
    return m.title+"new"+n.toStr()
  end function
  return bump()
end function`;

export async function checkOptionalAccess(sceneCheck, check) {
  const checks = cases
    .map(
      ([expr], i) => `m.calls=0
  try
    result=${expr}
    print "case${i} ";m.calls;" ";type(result);" ";result
  catch ex
    print "case${i} ";m.calls;" error ";ex.number
  end try`
    )
    .join('\n  ');
  const script = `sub init()
  gone=invalid
  item={title:"outer",child:{title:"inner"},blank:invalid}
  n=1
  zero=0
  no=false
  text=""
  holder={title:"case"}
  holder.setModeCaseSensitive()
  holder["Say"]=named
  m.title="scope"
  fn=function(n)
    return m.title+n.toStr()
  end function
  item.go=fn
  item.child.go=fn
  arr=[fn,"b"]
  ${checks}
  m.top.id="scene"
  print type(m.top?.getField?("id"))
  ' Renderer setup from the generated BaseView, first without a transition.
  hs_discard(m.activeAnimation?.releaseView?(m))
  m.activeAnimation={title:"transition"}
  m.activeAnimation.releaseView=sub(view)
    print m.title+" "+view.top.id
  end sub
  hs_discard(m.activeAnimation?.releaseView?(m))
  layoutKeys=["x","y"]
  print layoutKeys?.count?()
  print type(m.pendingState?.audioGuideItem)
end sub
sub hs_discard(value)
end sub
${functions}`;
  const source = `sub Main()
  m.calls=0
  p=CreateObject("roMessagePort")
  item={delay:delayMethod,wide:351&}
  first=item?.delay?(bump(),p)
  item=invalid
  second=item?.delay?(bump(),p)
  shadow={}
  shadow.setModeCaseSensitive()
  shadow["Count"]=bump
  print m.calls;" ";type(first);" ";first;" ";type(second)
end sub
function delayMethod(n,port) as LongInteger
  ignored=wait(3,port)
  return m.wide+n
end function
${functions}`;
  for (const debugMode of [false, true]) {
    await sceneCheck(
      'optional-access',
      '',
      script,
      async (page, logs) => {
        await page.waitForLoadState('networkidle');
        assert.deepEqual(
          logs.map(line => line.replace(/\s+/g, ' ').trim()),
          [...cases.map(([, expected], index) => 'case' + index + ' ' + expected), 'roString', 'transition scene', '2', 'Invalid']
        );
      },
      { debug: debugMode }
    );
    await check(
      'optional.brs',
      source,
      async (page, logs, file) => {
        await page.waitForLoadState('networkidle');
        assert.deepEqual(logs, [' 1 LongInteger  352 Invalid']);
        if (!debugMode) return;
        await debug(page, async (send, bind, paused) => {
          const url = pathToFileURL(file).href;
          const id = await bind(url, 11);
          assert.ok(id);
          const hit = await paused(
            () => page.reload({ waitUntil: 'commit' }),
            url,
            11,
            'Main',
            '[' +
              [
                'first',
                compileWatch('item?.count?()'),
                compileWatch('item?[unknown]'),
                compileWatch('shadow.count()'),
                compileWatch('shadow?.count?()'),
                'm.calls',
              ].join(',') +
              ']',
            [
              352,
              '@Invalid:invalid',
              '@Invalid:invalid',
              '@Error:Unsupported Watch call: count',
              '@Error:Unsupported Watch call: count',
              1,
            ]
          );
          assert.deepEqual(hit.hits, [id]);
          await send('resume');
          await hit.done;
        });
      },
      false,
      undefined,
      debugMode
    );
  }
}
