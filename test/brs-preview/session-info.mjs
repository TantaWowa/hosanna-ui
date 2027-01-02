import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';

// SessionInfo on a 4850X, OS 16.0.4. Registry contents and mutations
// below are synthetic and must only be exercised in an isolated preview.
const main = `sub Main()
  device = {}
  device.registry = CreateObject("roRegistry")
  device.appInfo = CreateObject("roAppInfo")
  app = device.appInfo
  if type(app) <> "roAppInfo" or not app.IsDev() or app.GetID() <> "dev" then throw "app identity"
  if app.GetValue("missing") <> "" or type(app.GetValue("missing")) <> "String" then throw "absent"
  if app.GetValue("PROBE_VALUE") <> "" then throw "case"
  print app.GetTitle() + "|" + app.GetVersion() + "|" + app.GetValue("probe_value")
  registry = device.registry
  if type(registry) <> "roRegistry" or type(registry.GetSectionList()) <> "roList" then throw "sections"
  capacity = registry.GetSpaceAvailable()
  if type(capacity) <> "Integer" or capacity <= 0 then throw "capacity"
  section = CreateObject("roRegistrySection", "Mock")
  if type(section) <> "roRegistrySection" or type(section.GetKeyList()) <> "roList" then throw "keys"
  if registry.GetSectionList().count() <> 0 or section.Exists("Name") then throw "dirty session"
  if section.Read("Name") <> "" or section.GetKeyList().count() <> 0 then throw "missing key"
  if not section.Write("Name", "Blue") or not section.Flush() then throw "write"
  again = CreateObject("roRegistrySection", "Mock")
  if again.Read("Name") <> "Blue" or not again.Exists("Name") then throw "handle"
  if not again.WriteMulti({first:"A", second:"B"}) or not registry.Flush() then throw "batch write"
  record = section.ReadMulti(["first", "absent", "second"])
  if record.first <> "A" or record.second <> "B" or record.count() <> 2 then throw "batch read"
  names = registry.GetSectionList()
  if names[0] <> "Mock" or names.GetHead() <> "Mock" or names.GetTail() <> "Mock" then throw "section list"
  if names.GetIndex() <> "Mock" or names.GetIndex() <> invalid then throw "cursor"
  if not names.ResetIndex() or names.GetIndex() <> "Mock" then throw "reset cursor"
  if type(names.ToArray()) <> "roArray" or type(names[0]) <> "roString" then throw "section strings"
  if registry.GetSpaceAvailable() >= capacity then throw "unchanged space"
  for each name in CreateObject("roRegistry").GetSectionList()
    for each key in CreateObject("roRegistrySection", name).GetKeyList()
      print name + "." + key + "=" + section.Read(key)
    end for
  end for
  if not again.Delete("Name") or section.Exists("Name") then throw "delete key"
  if not registry.Delete("Mock") or again.GetKeyList().count() <> 0 then throw "delete section"
  if registry.GetSpaceAvailable() <> capacity then throw "reclaim"
  if not section.Write("Name", "Next") or not section.Flush() then throw "reopen"
  print "done"
end sub`;

export async function checkSessionInfo(check, dir) {
  const stage = join(dir, 'session');
  mkdirSync(join(stage, 'source'), { recursive: true });
  writeFileSync(join(stage, 'source/main.brs'), main);
  for (const staged of [true, false]) {
    const input = (title, build, value) => {
      const manifest = strToU8(
        'title=' +
          title +
          '\r\nmajor_version=02\r\nminor_version=3\r\nbuild_version=' +
          build +
          '\r\nprobe_value=' +
          value
      );
      return staged ? manifest : zipSync({ manifest, 'source/main.brs': strToU8(main) });
    };
    await check(
      staged ? 'session/manifest' : 'session.zip',
      input('Local information', '0016', 'miXed 3'),
      async (page, logs, _path, rebuild) => {
        const verify = async identity => {
          await page.waitForLoadState('networkidle');
          assert.deepEqual(logs, [identity, 'Mock.Name=Blue', 'Mock.first=A', 'Mock.second=B', 'done']);
          logs.length = 0;
        };
        const initial = 'Local information|2.3.16|miXed 3';
        await verify(initial);
        // Simulate an unrelated app at the same origin using the old key.
        await page.evaluate(() => localStorage.setItem('hosanna:/:Mock:Name', 'unrelated'));
        await page.reload();
        await verify(initial);
        await rebuild(input('New build', '17', 'A=B'));
        await page.reload();
        await verify('New build|2.3.17|A=B');
        assert.equal(await page.evaluate(() => localStorage.getItem('hosanna:/:Mock:Name')), 'unrelated');
      }
    );
  }
}
