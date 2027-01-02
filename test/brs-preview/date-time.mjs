import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';

// DateProbe on an Ultra 4850X, OS 16.0.4, observed in winter. The clock
// reports today's offset, but converts the stored instant on every call.
export async function checkDateTime(sceneCheck) {
  for (const [timezoneId, offset, local, again] of [
    ['Europe/London', 0, '2024-07-01T01:15:10.234Z', '2024-07-01T02:15:10.234Z'],
    ['America/Los_Angeles', 480, '2024-06-30T17:15:10.234Z', '2024-06-30T10:15:10.234Z'],
    ['Asia/Kathmandu', -345, '2024-07-01T06:00:10.234Z', '2024-07-01T11:45:10.234Z'],
  ]) {
    await sceneCheck(
      'date-time',
      '<Label id="status" />',
      `sub init()
        ' HsDate constructs independent clocks, then resets from UTC seconds.
        utc = createObject("roDateTime")
        c = createObject("roDateTime")
        c.ToLocalTime()
        if c.AsSeconds() <> utc.AsSeconds() - ${offset} * 60 then throw "initial local clock"
        utc.Mark()
        c.FromSeconds(utc.AsSeconds())
        c.ToLocalTime()
        if c.AsSeconds() <> utc.AsSeconds() - ${offset} * 60 then throw "local reset"
        c.FromISO8601String("2024-02-29T01:45:00.123Z")
        if c.GetWeekday() <> "Thursday" or c.GetDayOfWeek() <> 4 or c.GetLastDayOfMonth() <> 29 then throw "leap day"
        if c.ToISOString() <> "2024-02-29T01:45:00Z" or c.GetMilliseconds() <> 123 then throw "leap UTC"
        if type(c.GetDayOfWeek()) <> "Integer" or type(c.GetLastDayOfMonth()) <> "Integer" then throw "date types"
        c.FromISO8601String("2024-07-01T00:15:10.234Z")
        if c.GetWeekday() <> "Monday" or c.GetDayOfWeek() <> 1 or c.GetLastDayOfMonth() <> 31 then throw "July"
        if type(c.GetTimeZoneOffset()) <> "Integer" or c.GetTimeZoneOffset() <> ${offset} then throw "current offset"
        c.ToLocalTime()
        if c.ToISOString("milliseconds") <> "${local}" or c.GetMilliseconds() <> 234 then throw "local"
        c.ToLocalTime()
        m.top.findNode("status").text = c.ToISOString("milliseconds")
      end sub`,
      async page => {
        await page.getByText(again, { exact: true }).waitFor();
        assert.equal(await page.locator('#status').textContent(), again);
      },
      { timezoneId, controlClock: true }
    );
  }

  await sceneCheck(
    'calendar-task',
    '<Label id="status" />',
    `sub init()
      c = createObject("roDateTime")
      c.FromISO8601String("2024-03-31T01:30:00.456Z")
      c.ToLocalTime()
      if c.ToISOString("milliseconds") <> "2024-03-31T02:30:00.456Z" then throw "spring gap"
      c.FromISO8601String("2024-10-27T00:30:00.789Z")
      c.ToLocalTime()
      c.ToLocalTime()
      if c.ToISOString("milliseconds") <> "2024-10-27T01:30:00.789Z" then throw "fall overlap"
      m.worker = createObject("roSGNode","CalendarTask")
      m.worker.observeField("result","finished")
      m.worker.control = "run"
    end sub
    sub finished()
      if m.worker.callFunc("original") <> "2024-06-30T23:45:10.234Z" then throw "Task changed the original"
      m.top.findNode("status").text = m.worker.result
    end sub`,
    page => page.getByText('2024-07-01T00:45:10.234Z', { exact: true }).waitFor(),
    {
      timezoneId: 'Europe/London',
      files: {
        'components/CalendarTask.xml': strToU8(`<component name="CalendarTask" extends="Task">
          <interface><field id="result" type="string"/><function name="original"/></interface>
          <script type="text/brightscript"><![CDATA[
            sub init()
              m.top.functionName = "work"
              m.clock = createObject("roDateTime")
              m.clock.FromISO8601String("2024-06-30 23:45:10.234")
              m.early = createObject("roDateTime")
              m.early.FromISO8601String("1970-01-01T00:00:01.001Z")
            end sub
            function original()
              return m.clock.ToISOString("milliseconds")
            end function
            sub work()
              if m.early.AsMillisecondsLong() <> 1001 then throw "Task lost a millisecond"
              m.clock.ToLocalTime()
              if m.clock.GetMonth() <> 7 or m.clock.GetDayOfMonth() <> 1 then throw "rollover"
              if m.clock.GetHours() <> 0 or m.clock.GetLastDayOfMonth() <> 31 then throw "local July"
              if m.clock.AsMillisecondsLong() <> 1719794710234 then throw "rollover precision"
              m.top.result = original()
            end sub
          ]]></script></component>`),
      },
    }
  );
}
