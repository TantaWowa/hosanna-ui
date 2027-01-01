import { strToU8, zipSync } from 'fflate';

// Only the test host edits this synthetic input. Both debuggers run these
// same bytes and pause on the same statements in the original XML and BRS.
export const task = 'components/Worker.xml';
export const scene = 'components/Board.xml';
export const shared = 'components/shared.brs';

export function callbackChannel(edited = false) {
  const files = {
    'source/Main.brs': `sub Main()
  screen = CreateObject("roSGScreen")
  board = screen.createScene("Board")
  screen.show()
end sub`,
    [scene]: `<component name="Board" extends="Scene">
  <children>
    <Label id="title" text="Press Right" translation="[120,90]" />
    <Card id="West" bias="10" translation="[120,200]" />
    <Card id="East" bias="20" translation="[700,200]" />
  </children>
  <script type="text/brightscript"><![CDATA[
    sub init()
      m.worker = createObject("roSGNode", "Worker")
      m.worker.observeField("result", "showResult")
      m.worker.control = "run"
      m.top.setFocus(true)
    end sub
    function onKeyEvent(key, press)
      if not press or key <> "right" then return false
      m.worker.request = m.worker.request + 1
      return true
    end function
    sub showResult(event)
      amount = event.getData()
      caption = "Round " + stri(m.worker.result)
      m.top.findNode("title").text = caption
      m.top.findNode("West").amount = amount
      m.top.findNode("East").amount = amount
    end sub
  ]]></script>
</component>`,
    [task]: `<component name="Worker" extends="Task">
  <interface>
    <field id="request" type="integer" />
    <field id="result" type="integer" />
  </interface>
  <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.functionName = "work"
      m.port = createObject("roMessagePort")
      m.top.observeFieldScoped("request", m.port)
    end sub
    sub work()
      while true
        message = wait(0, m.port)
        value = message.getData()
        if value = 1 then
          stop
        end if
        m.top.result = value
      end while
    end sub
  ]]></script>
</component>`,
    'components/Card.xml': `<component name="Card" extends="Group">
  <interface>
    <field id="bias" type="integer" />
    <field id="amount" type="integer" onChange="update" />
  </interface>
  <script type="text/brightscript" uri="shared.brs" />
  <script type="text/brightscript" uri="pkg:/components/shared.brs" />
  <children><Label id="label" text="Ready" /></children>
</component>`,
    [shared]: `sub init()
  m.label = m.top.findNode("label")
  m.count = 0
end sub

sub update()
  ${edited ? "extra = 100\n  total = m.top.amount + m.top.bias + extra" : "total = m.top.amount + m.top.bias"}
  m.count = m.count + 1
  m.label.text = m.top.id + " " + total.toStr()
end sub`,
  };
  const bytes = Object.fromEntries(Object.entries(files).map(([key, text]) => [key, strToU8(text)]));
  return zipSync(bytes, { mtime: new Date(2020, 0, 1) });
}
