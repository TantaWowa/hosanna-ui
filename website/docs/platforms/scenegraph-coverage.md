---
id: platforms-scenegraph-coverage
title: SceneGraph support in BrightScript preview
description: Run a Roku package in Edge and check which SceneGraph nodes the browser emulator can exercise.
---

# SceneGraph support in BrightScript preview

Use `hst preview` to try a **trusted** Roku package on your computer.
Check the [node table](#node-inventory) for the behavior you need or
see [how the preview compares with Roku](#roku-comparisons).
If a row is missing a feature, [contribute a SceneGraph fix](./contribute-scenegraph.md).

## Run a package

Use the matching SDK and Tools from a bootstrapped `brs-support`
checkout. Point HST at a project, staged channel folder or file. Your
native channel needs no Hosanna dependencies or code changes.

```bash
HST="$PWD/node_modules/.bin/hst"
"$HST" preview "/path/to/My Channel"
"$HST" preview ./channel.zip
"$HST" preview ./main.brs
"$HST" preview ./main.js
```

Inside the channel folder, `"$HST" preview` uses the current directory.
Check the selected input and path in the terminal. Keep `manifest`,
`source/` and any `components/` at the root of the directory or ZIP.
Keep assets at their package paths. For example, `pkg:/images/icon.png`
resolves to `images/icon.png` inside that directory. The preview checks
the exact spelling first, then tries a [case-insensitive package lookup](#packaged-posters).
Mapped HTTP and HTTPS responses still require the exact URL. Use a
dedicated staging directory with no private files or symbolic links.

### Build an existing Roku project

In your project folder, run `"$HST" preview --debug`. HST prints the
selected configuration and a loopback URL. If more than one project or
channel matches, choose the desired folder or pass the file explicitly.

| Input | What HST runs |
| --- | --- |
| `"$HST" preview ./rokudeploy.json` | Native BrightScript, XML and assets at the configured package paths |
| `"$HST" preview ./bsconfig.json --debug` | BrighterScript compiled to BrightScript, then directly to JavaScript for the simulator |
| `"$HST" preview ./manifest` | The staged channel exactly as laid out on disk, skipping project builds |

For example, a `files` entry of
`{"src":"artwork/mark.png","dest":"images/brand/mark.png"}` makes the
image available at `pkg:/images/brand/mark.png`. Keep the manifest in
the file list and map the entry point into `source/`. For BrighterScript,
open the saved `.bs` file in Edge Sources and set a breakpoint inside a
namespace function. Reload to hit startup code. HST supplies local maps
even when the normal build disables them.

Keep inherited configuration files, source patterns and assets inside
the selected project. Preview rejects symbolic links and executable
build hooks such as BrighterScript `plugins` and `require`. It leaves
configured output directories and ZIPs untouched. If your project needs
a plugin or custom build, use your usual build and preview its staged
manifest or ZIP. For standalone Roku Solid projects, select the built channel.

### Compare JavaScript and generated Hosanna BrightScript

Start the [app starter](./web.md) with `npm run dev` and open the HST
address in Edge. The green dot marks the **running** build. The highlighted
option selects what will run on the next restart.

1. Start in **JavaScript** for Vite hot reload. Add `?case=Preview` to
   the address to try a launch argument.
2. Select **BrightScript**, then **Restart**. HST builds a temporary Roku
   channel with the installed HSC compiler. The simulator compiles its
   BrightScript directly to JavaScript and loads the generated XML and
   packaged assets. The toolbar shows **HSC** and the first eight characters
   of the channel hash. The terminal prints the full hash.
3. Use **Restart** again to build recent edits. **Cancel** stops a build.
   If the build fails, the current app stays open. Fix the reported error
   and choose **Retry**.
4. Select **JavaScript** and **Restart** to resume Vite development.

A successful restart replaces the app in the same tab. It clears in-memory
navigation, focus, timers, Tasks and observers. The URL query, fragment,
device preset and frame toggle stay with the session. Frame overrides need
tab storage. The JavaScript capability panel is specific to that runtime.
The generated channel uses its Roku manifest for design resolution.

The switch needs a trusted HST browser development session on local HTTP,
the starter Roku layout and the project's installed npm compiler. It
uses the session's development environment and build profile. `env` and
`profile` select the host configuration. They stay in the URL and are
omitted from the generated app's launch arguments. A different setting
produces an error. Package filenames retain their literal query characters.
Standalone native ZIP and BrightScript previews keep their own launch
arguments and run directly without a JavaScript mode selector.

#### Preview an existing build

To run a staged channel separately with debugging, use the `HST` path
from [Run a package](#run-a-package) in a trusted app starter.

```bash
npm run build:roku
"$HST" preview . --debug
```

Check that HST prints `Input: generated BrightScript`, the channel
directory and its ZIP hash. Open the printed address in Edge. Append
`?case=Preview` to pass that launch value to the app. HST compiles
the staged BrightScript directly to JavaScript and loads the generated
XML and packaged assets. It never runs the project's build scripts.
**Rebuild and restart preview after edits** to pick up new output.

HST reads `cwd` and `outDir` from `platforms/hsconfig-roku.json`.
The starter writes components to `platforms/roku/src/components`.
The adjacent `manifest` and `source/` identify the channel root.
If the project also contains a native build, choose the output
explicitly with `"$HST" preview platforms/hsconfig-roku.json --debug`.
Keep the output inside the selected directory and free of symbolic links.
For a custom layout, pass the staged manifest or ZIP directly.

With valid HSC maps, look for `pkg:/src/app/AppShell.ts` in Edge
Sources. Set a breakpoint in `getViews` and reload. The debugger uses
the TypeScript embedded at build time. Without those sources, errors
and breakpoints use the generated BrightScript. See the
[starter comparison](./contribute-scenegraph.md#compare-the-unchanged-media-starter)
for a repeatable focus check.

### Identify the channel build

For a ZIP, staged channel or native project, the terminal prints
`Channel ZIP SHA-256`. Check the same value in the `X-HST-Channel-SHA256`
response header in Edge. For a supplied ZIP, compare it with
`shasum -a 256 ./channel.zip`. HST keeps every byte of that archive.
For a staged channel or project, HST builds a repeatable ZIP in memory.
Restart after editing an asset or script and check the new hash.

The hash identifies the channel package. Keep the launch arguments,
offline responses and preview revision with your results too.
The [comparison workflow](./contribute-scenegraph.md#verify-the-channel-package)
uses the same build for both targets. Running `hst preview` by itself
only starts a local server. Standalone scripts run without a channel ZIP.

### Check app metadata and registry state

For an unexpected app title or version, check the `manifest` in the
[actual channel build](#identify-the-channel-build). Restart the preview
after rebuilding. [`roAppInfo`](https://developer.roku.com/dev/docs/ifappinfo)
reads `title` and combines `major_version`, `minor_version` and
`build_version` as numbers. For example, `02`, `03` and `0016` produce
`2.3.16`. `GetValue("major_version")` still returns `"02"`. Keys are
case-sensitive, spaces around `=` matter and the last duplicate wins.
A missing key returns an empty string. The sideloaded preview uses
`dev` for both the channel ID and synthetic developer ID.

Each BrightScript launch gets an empty, in-memory registry. All
`roRegistry` and `roRegistrySection` handles in that launch share writes.
Use `Exists` to distinguish an absent key from an empty value. `Flush`
succeeds within the session. Reloading or restarting discards the data.
The preview leaves browser storage and the physical Roku untouched.
For a failed write, check `GetSpaceAvailable()`. The simulator estimates
[Roku's 32 KiB limit](https://developer.roku.com/dev/docs/ifregistry)
using UTF-8 section names, keys and values. Device overhead may differ.

### Test device events without changing settings

BrightScript channels use a local device profile. Attach a message port
to `roDeviceInfo` **before** enabling Audio Guide, link, internet or
low-memory notifications. The first event describes the simulated audio
output. Enabling internet notifications adds a status event once per
disabled-to-enabled transition. Check the fields in `event.GetInfo()` to
tell the events apart.

In Edge DevTools, run the following in the preview tab after the channel
subscribes. This disconnects the simulated network, enables the screen
reader flag and sends a memory warning. Refresh the tab to start clean.

```js
const simulate = detail =>
  window.dispatchEvent(new CustomEvent('hosanna:device-emulation-command', { detail }));
simulate({
  type: 'patch',
  patch: {
    runtime: {
      network: { connected: false },
      accessibility: { screenReaderEnabled: true },
      memory: { usagePercent: 81 },
    },
  },
});
simulate({ type: 'trigger', trigger: { type: 'memoryPressure', level: 'Low' } });
```

Changes from these commands carry `simulated: true`. The preview sends
only enabled notifications. `roAppMemoryMonitor` receives the usage
percentage and the older `roDeviceInfo` registration receives the memory
level. The simulator uses a synthetic 128 MiB foreground budget. It does
not sample the browser heap or monitor host connectivity.

`roAudioGuide` and `roTextToSpeech` remain silent. Only the latter accepts
a speech port. Voice lists are empty, speech requests return `-1` and
there are no speech completion events. Check real speech, hardware limits
and operating system callbacks on a device.
[See the measured registration behavior](./contribute-scenegraph.md#verify-silent-device-registration).

### Compare startup timing

Use `--timing native` when comparing an animation that starts on launch.
The terminal prints the active timing mode and channel hash.

```bash
npx hst preview ./channel.zip --timing native
```

For a ZIP, staged channel or built project, the simulator waits until
`splash_min_time` milliseconds after page navigation before entering
`RunUserInterface` or `Main`. Loading assets counts toward that minimum.
An omitted value or zero adds no wait. A Roku may still spend longer
starting the channel. For example, on an Ultra running OS 16.0.4,
three controls with the field omitted, zero and 500 ms took 744–760 ms
to reach the first print. The 1,000 and 2,000 ms controls took 1,049
and 2,052 ms.

The emulated 1080p display prefers packaged `splash_screen_fhd` artwork
and falls back to `splash_screen_hd`, even for an HD scene. Smaller
images are centered over `splash_color`. Without a local image, the
preview stays black. It does not reproduce the player's wallpaper or
launch transition.

Leave off the flag or use `--timing fast` to skip the splash during
development. Standalone `.brs` and `.js` files always start immediately.
The timing setting stays separate from URL arguments and works with
`--debug`.

### Launch and send input

Open the printed loopback URL in Edge. Use the arrows to move, Enter for
OK and Escape for Back. Space sends Play. In a focused `ScrollableText`,
Page Up and Page Down move by a page. Stop the server with Ctrl+C. Restart it after edits.
The server executes local code. Only open packages you trust.

Declare `RunUserInterface` or `Main` in `source/`. The preview follows
[Roku's entry-point order](https://developer.roku.com/dev/docs/dev-environment#entry-points)
and selects `RunUserInterface` if both exist. Add `?id=42` to the
preview URL to pass the string `"42"` as `launch.id` to the selected
function, for example `sub Main(launch as Object)`.

A component can declare `sub run()` or `function Run()` and use its
name in `observeField("fire", "run")` or `m.top.functionName = "run"`.
The callback uses that component's `m`. A direct `Run(...)` calls Roku's
built-in script loader. The preview warns and returns `invalid` for a
script path because it executes only the compiled channel. It never loads
additional code from a path. See the [device checks](./contribute-scenegraph.md#check-brightscript-expressions).

For a first check, point preview at the `ExtendingCustomComponents` folder in the
[Roku samples](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components).
A red square shows that the inherited initializer called the derived
component's color function. In the preview it measures 200 × 200 at
(860, 440). The sample calculates its position from the Full HD display
size and draws it in an [HD scene](#display-and-scene-coordinates).

## Find the original source in Edge

Add `--debug` for named locals, mixed-case field watches and stepping
through BrightScript functions. Leave it off for timing measurements.
Edge can lose a key release while paused. In SceneGraph debug sessions,
each arrow keydown, including a repeat, sends one press and release before
the next frame. Run without `--debug` to test hold and release timing.
Plain JavaScript and `roScreen` input keep their usual behavior.

```bash
npx hst preview ./main.brs --debug
npx hst preview ./channel.zip --debug
```

In Edge DevTools, open **Sources**, choose **Open file** and search for
the BrightScript filename. Staged files, including component XML and
imported scripts, use their local `file:` URLs. A standalone BrightScript
file does too. An embedded source without a matching file keeps a
`pkg:/` URL. A ZIP keeps package paths such as `pkg:/source/main.brs`. For inline
BrightScript, open the component XML and find the statement inside
`<![CDATA[`. Set a breakpoint on an executable line and reload the
preview to catch startup code.

A shared script has one source entry even when two components import it.
Inspect `m.top` while paused to identify the component instance. Only the
active branch of a manifest conditional has executable locations.

To try it with an unchanged sample, select the folder for
[FloatingFocusWrap](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/screen%20elements/target_group/FloatingFocusWrap)
and run preview with `--debug`. In `movingFocusRowWithWrap.xml`, set a
breakpoint at `advance()` on line 95, then press Right in the preview.
**Scope** shows `key` as `"right"`, `press` as `true` and `handled` as `false`.
Add `m.top.id` and `m.currItemIndex` to **Watch**. **Step into** reaches
line 39. **Step over** reaches line 40. **Step out** returns to line 100,
where the index is now 1. **Resume** lets the preview repaint.

A BrightScript `STOP` pauses execution when the debugger is attached.
With the debugger closed, execution continues. If stepping shows generated
helpers, enable automatic ignore listing in DevTools settings. To inspect
those frames intentionally, select **Show ignore-listed frames** in
**Call Stack**.

In a debug build, arguments and locals such as `scale` and `layout` keep
their names even when the preview uses helpers with the same names.
Check **Scope** in Edge or **Variables** in VS Code for the current frame.
In Edge DevTools, Watch uses JavaScript and spelling matters. Use the
displayed name for a type suffix, a reserved word or a generated binding
such as `R`. In VS Code, use [BrightScript in Watch](#brightscript-in-watch).

### Generated BrightScript

For a local debug build, keep each compiler map beside its generated file.
For example, include `source/Main.brs.map` next to `source/Main.brs`.
A ZIP can supply original source text in the map’s `sourcesContent` or
as a file at the path named by the map. For standalone `Main.brs`, use
`Main.brs.map` with embedded source text. Preview never opens a host file
or contacts a server named by a map.

Search **Sources** for the mapped `.bs`, `.ts` or `.tsx` file. For example,
an HSC map can point to `pkg:/src/logic/SceneLogic.ts`. If a generated
TypeScript file also has a map to a Solid component, preview follows it
to TSX. Without that second link, the debugger shows TypeScript. A
prebuilt BrighterScript ZIP that records only an absolute path to the
original file keeps its BrightScript locations. Select the project’s
`bsconfig.json` to build with the original local sources.

Keep source files and maps in a private debug build. The regular Solid
catalog ZIP omits compiler maps. Rebuild the code and maps together after
edits. Preview rejects mismatched filenames and out-of-range positions,
but a map cannot reliably identify every edit to a file of the same size.

The local `/app.js.map` response includes original source text. Keep it
private. Stop the preview server with Ctrl+C when you finish.

## Debug BrightScript in VS Code

Use desktop VS Code with its built-in JavaScript debugger, Microsoft Edge
and matching builds of the Hosanna UI extension, HST and SDK from
`brs-support`. The native Roku channel needs no Hosanna packages.
If the npm `hst` is unavailable on PATH, set **Preview Tools Path** in
VS Code User Settings to the absolute path of the built `packages/tools`
folder.

1. Open a trusted local folder, select a saved `.brs` file and set a
   gutter breakpoint on an executable statement.
2. Press **F5** or select **Debug in Simulator** in the Run and Debug
   start view. HST builds the app with local maps and VS Code launches
   Edge. A fresh workspace needs no `launch.json`, terminal or URL.
3. Staged sources open at their original paths. For a ZIP, right-click
   it in Explorer, select **Hosanna UI: Debug in Simulator** and choose a
   read-only package source. **Hosanna UI: Open Preview Source** opens
   another file in the same session. For example, choose
   `pkg:/components/movingFocusRowWithWrap.xml` to follow the
   [FloatingFocusWrap steps](#find-the-original-source-in-edge).
4. Press Right in Edge or refresh the page to run startup code again.
   Check **Variables** and **Watch** in VS Code. Use Step Into, Step
   Over, Step Out and Continue.

F5 runs the enclosing staged channel for `.brs` files in `source/` or
`components/` and XML files in `components/`. Keep the channel's
`manifest` and `source/` inside the workspace. A standalone `.brs` file
runs by itself. If a launch configuration is already selected, F5 keeps
using it. With multiple BrightScript debuggers, choose **Hosanna UI:
Debug in Simulator** when prompted.

Use the same command in the Command Palette to pick a different target.
For a folder with multiple project types, right-click the staged
`manifest` in Explorer. To pass launch arguments, set
`vsc-hosanna-ui.previewLaunchArguments` to an object of strings such as
`{"id":"42"}` before starting.

Set a breakpoint on the first statement after a Task's `wait()` or
`sleep()`. Continue and trigger the message or let the timer expire. In
the Roku **SimpleTask** ZIP, pause on `m.top.index = m.top.index + 1`
in `SimpleTask.xml` and on the first line of `onIndexChanged` in
`SimpleTaskScene.xml`. The Task reads 0 before the first increment.
Its observer reads 1. Step Over visits the nested `stri()` call and then
the label assignment. A BrightScript `STOP` still pauses with the
debugger attached, even after you clear the gutter breakpoints.

For a single-line call statement such as `paint("Focus")`, press **Step Into**
once. Inspect the argument in `paint`, then **Step Out** to the next
statement in the caller. Two statements separated by `:` have different columns.
A loop can revisit the same breakpoint on each pass.

This works for named functions called with literals or variables in a
SceneGraph component or in the same standalone script. Calls inside
expressions, method calls and arguments that read fields or call other
functions can have additional stops. To pause inside a specific function,
set a breakpoint there and continue.

### BrightScript in Variables

At a breakpoint in a `.brs` file or an inline XML script, select a
BrightScript frame in **Call Stack**. Both **Variables** and **Watch**
follow that frame. Try selecting the caller and then the original frame.
The read-only tree works with workspace files and read-only ZIP sources.

| Expand | What to look for |
| --- | --- |
| **Locals** and **Arguments** | Original names, including type suffixes such as `count%`. Expand arrays by index and associative arrays by key. |
| **m** | The current receiver and its private members. A component label such as `DerivedPanel #8 (right)` gives its type, debugger identity and optional node id. |
| **top** under **m** | Inspect `id`, `content` and `focusedChild` first. Expand a content node to see its own fields. |
| **global** under **m** | The node shared with other components in this scene. |
| **Component functions** and **Inherited functions** | The component, file and line that supply each active function. An override appears once, under its owner. Standalone scripts show **Script functions**. |

To distinguish two instances using a shared script, stop in the same
method on each and compare the numbers beside **m**. Returning to an
existing instance keeps its number. Restarting or reloading starts a
new set of numbers. Calling a method on an associative array or assigning
`m` can change the receiver within a frame.

In **SimpleTask**, expand **m** and **top** at the two breakpoints
above. After Continue, the observer sees its own scene fields. A value
marked `(cycle)` points back to an object already on that branch.
`<unavailable>` means a field is absent or cannot be read at this stop.
`invalid` is a BrightScript value.

### BrightScript in Watch

In VS Code, pause on a `.brs` statement or inline BrightScript in a
component XML file. Select a frame in **Call Stack**, then use **+** in
**Watch**. Each expression reads the selected invocation's arguments,
locals and `m`. This works with a workspace file or a read-only ZIP.

For **FloatingFocusWrap**, pause at `advance()` on line 95 as in the
[Edge example](#find-the-original-source-in-edge). Try these expressions.

| Expression | What to check |
| --- | --- |
| `kEy = "right" and press` | True on Right key down. The comparison leaves `key` unchanged. |
| `not handled` | True before the handler consumes the key. |
| `m.currItemIndex <> 0` | False at the first item, then true after advancing. |
| `Type(m.top)` | `"roSGNode"` |
| `m.top.subType()` | `"MovingFocusRowWithWrap"` |

Step into the call. At line 39, `key` and `handled` are out of scope.
Select `onKeyEvent` in **Call Stack** to see them again. Step out to
line 100 and check that `m.currItemIndex` is now 1.
Watch reevaluates as you step, change frames or pause after a reload.
In a shared script, use `m.top.id` to distinguish instances. Read a
SceneGraph global with `m.global.role` if the app defines it.
`GetGlobalAA()` reads the current script's global associative array.

Use dotted names, bracketed indexes such as `roster[1].label`,
parentheses, comparisons, `and`, `or`, `not` and arithmetic including
integer division (`7 \ 2`) and `mod`. Use `Type(value)` and
`Type(value, 3)` to check [boxed values](./contribute-scenegraph.md#check-brightscript-expressions).
To handle a missing node, use optional access in an expression such as
`m.top?.findNode?("title")?.id`. Each question mark guards one operation.
A missing key can return `invalid`. A syntax error, division by zero or
a comparison like `"7" = 7` shows a BrightScript error instead.

If a local has the same name as a built-in, add both expressions to
Watch. With `len = 17`, the expression `len` reads 17 and `Len("abc")`
returns 3. The same rule applies when a function argument is named `len`.

Watch accepts one read-only expression per entry. It supports
`Box`, `Str`, `Len`, `InStr`, `Left`, `Right`, `Mid`, `LCase`, `UCase`, `Abs`, `Int`,
`Fix`, `FormatJson` and selected methods such as `count()`, `lookupCI()`,
`findNode()`, `getChild()` and `getData()`. App function calls, updates
such as `count++`, setters and waits are rejected. Step over the app's
call and watch its result. The Debug Console and ordinary JavaScript
sessions still use JavaScript.

### Reload after editing

Save the file or rebuild your ZIP. Run **Hosanna UI: Reload BrightScript
Preview**. HST rebuilds the target with the same launch arguments. If
the build fails, fix the indicated source and try again. The previous
session stays available. Refreshing the browser reruns the current snapshot.

Each workspace folder can have a separate debug session. Select it in
Run and Debug before reloading. **Debug in Simulator** reuses a running
session only for the same input, build and launch values. Stop it before
switching targets in the same folder.

VS Code tracks edits to workspace breakpoints. A ZIP breakpoint follows
its full package path. In a changed file the extension moves only a unique,
unchanged line that still has a mapping. Set skipped breakpoints again
in the new source. A hollow breakpoint can mean the line has no executable
code or the map points to an [upstream source](#generated-brightscript).

Stop the debugger to release its local HST server and remove its temporary
package copies and breakpoints. Workspace files and breakpoints stay intact.

### Connect to an existing preview

If you started `npx hst preview ./channel.zip --debug` yourself, choose
**Hosanna UI: Debug BrightScript Preview** and paste its loopback URL,
including any launch arguments. Open any saved workspace sources first.
For this manual connection, restart HST before reloading and confirm the new
URL in the editor. Stop the external HST server separately with Ctrl+C.

## How it runs

Tools parses BrightScript and XML with BrighterScript and emits JavaScript.
The compiler resolves manifest flags such as `bs_const=debug=true;trace=false`
in `#if` blocks across source files, imported component scripts and inline
CDATA. Legacy CR line endings work alongside CRLF and LF.

The browser calls those functions directly. Plain JavaScript modules can run
top-level code or export a named or default `main(launch, canvas)`.

The browser bridge emulates Roku SceneGraph with virtual nodes. Hosanna UI
builds on SceneGraph. Raw ZIPs can use that emulation without using Hosanna
controls. A node implemented for a Hosanna app still needs a binding to
BrightScript fields, events and XML before a ZIP can use it.

Each XML instance owns its `m` and script functions. Its ancestors share
that instance. Base initialization runs first and calls can reach derived
overrides. Separate instances share `m.global` through the screen.
Keep blocking work out of field callbacks. [Tasks](#task-behavior) yield at
waits, sleeps and message-port polls on the browser event loop. A busy
loop without these calls can freeze the preview.

In `card.describe()`, the method starts with `m` set to `card`. If you
detach the function with `describe = card.describe` and call `describe()`,
it starts with the script's `m`. Assigning `m = other` changes the receiver
for the rest of that call, even across a wait. If the assignment is skipped,
the original receiver stays in effect. The caller keeps its own `m`, and
`GetGlobalAA()` still returns the script's associative array.

Tools resolves a component script by its exact package path first. A
case-insensitive match works when only one file matches. For example,
`AdvancedRowList` refers to `content/content.brs` in a `Content` directory.
Missing and ambiguous imports fail at compile time. XML text accepts numeric
character references such as `&#xA;` for line breaks.

If `components/Counter.xml` imports both `shared.brs` and
`pkg:/components/shared.brs`, the preview binds that file once in `Counter`.
Each instance still runs its own initializer and keeps its own state.
Another component can import the same file. Inline CDATA blocks remain
separate, and two different scripts in one component that declare the
same function still produce a duplicate function error.

## Inherited component initialization

For an ordinary XML child, both the base and derived `init()` see the
component's defaults. On an Ultra 4850X running Roku OS 16.0.4, the
child's `id` was empty and `getParent()` returned `invalid`. The child
could already reach the scene with `getScene()`.

The parent becomes available before the caller's XML attributes run.
Attribute order matters when a field has an `onChange` handler.

| Child in the caller's XML | What the title callback saw |
| --- | --- |
| `<Derived id="a" title="West" visible="false"/>` | ID `a`, visible, zero earlier children |
| `<Derived title="East" id="b"/>` | Empty ID, visible, one earlier child |
| `<Base visible="false" id="c" title="Base"/>` | ID `c`, hidden, two earlier children |

The parent is a Group. Its child list includes the new child only after
those assignments finish. A script setting `title` after `createChild()`
returns sees the new child in the list. Removing it clears the parent
while `getScene()` still returns the live scene.

An inherited helper can call a derived override even during base
initialization. `callFunc` returned `invalid` for both a private helper
and an unknown function. Alternating calls kept each sibling's counter
separate, and a replacement started with a fresh counter. The [component
checks](./contribute-scenegraph.md#check-component-scopes) cover these
cases separately from renderer-created grid cells.

## Scene startup

`CreateScene()` returns a handle. Call `screen.show()` before reading the
scene's fields. During the first `show()`, XML children initialize first.
The scene's `init()` sees its XML defaults. The preview then applies field
writes and observer requests from Main in call order, before returning
to the caller. Use the same scene handle after `show()`.

For example, when Main wrote red, blue, blue and green before showing a
scene, the observer installed by `init()` received red, blue and green.
The ordinary string field suppressed the repeated value. A port registered
by Main before `show()` missed a change to `ready` made inside `init()`.
A second `show()` left the initialized scene in place. Closing an unseen
screen discarded its pending work and delivered one close event. A new
screen could then start normally.

The [startup checks](./contribute-scenegraph.md#check-scene-startup) use a
Roku Ultra 4850X on OS 16.0.4. In one separate run, Main tried to read
`scene.ready` before showing the scene. The channel stayed active, but
the read had neither returned nor raised a caught error at the 13.46 s
checkpoint. The preview raises a catchable error so the browser stays
responsive. An uncaught read points back to the original BrightScript
expression. The device trace establishes no return value or timeout.
A second device run exited after closing an already visible screen,
before a replacement screen could be verified.

### Scene backgrounds

A new `Scene` has an empty `backgroundURI` and a ready `Poster` at
child zero. Changing `backgroundColor` updates the readable color while
the default image stays visible. To show a solid fill, clear the URI
even when it already reads as an empty string.

```brightscript
m.top.backgroundColor = "0x102438FF"
m.top.backgroundURI = ""
```

On the Ultra 4850X (Roku OS 16.0.4), the initial color read as
`0x0B001BFF` and the image measured RGB (48, 47, 63). Clearing the URI
removed the Poster before the URI observer ran. A packaged bitmap
filled the scene behind its XML children. Replacing it kept the Poster
identity. A missing image left a failed Poster and exposed the fill.
In the sampled fills, zero alpha showed black. The nonzero values
retained the RGB channels, including at alpha `0x01`.

On January 2, 2027, we compared four [interior regions](./contribute-scenegraph.md#check-scene-backgrounds)
per checkpoint with the Ultra. Both simulators ran the same packages in
Edge. A match required all four RGB means within three levels per channel.

| Checkpoints | Hosanna `b6853e7` | brs-engine 2.7.4 with SceneGraph 0.7.4 |
| --- | ---: | ---: |
| SceneColors | 6/6 | 5/6 |
| Image changes, HD | 11/11 | 3/11 |
| Image changes, Full HD | 11/11 | 3/11 |
| Solid alpha | 7/7 | 2/7 |
| Visibility, opacity and removal | 9/9 | 0/9 |

In the last row, brs-engine exposed the XML Rectangle as child zero.
Five checkpoints differed. Removing that child triggered an invalid
reference, leaving the remaining four checkpoints unverified.

Hosanna also matched all 19 ordered SceneColors records, including
the types and initial color. brs-engine matched 18. Both matched all
six focus and selection records in the native station guide.

The following percentages are changed pixels in each unchanged Roku
Solid SDK 2.20.0 sample's final foreground crop. Lower is closer to Roku.
The strict comparison still counts any channel difference above 24.

| Sample | Hosanna `7abfe74` | Background fix `b6853e7` | With vertical alignment `f9556aa` | brs-engine |
| --- | ---: | ---: | ---: | ---: |
| Key handler | 98.24% | 6.27% | 6.27% | 98.48% |
| Baseline | 99.87% | 2.46% | 1.30% | 99.40% |
| Anchor node | 62.90% | 7.96% | 7.96% | 67.11% |
| Dynamic component | 18.06% | 6.63% | 6.63% | 18.05% |
| FlexGrid | 15.75% | 0.37% | 0.37% | 15.85% |

FlexGrid and Baseline met the 2% crop threshold in the integrated build.
On Baseline, the first visible title and subtitle pixels moved from rows
565 and 659 to 475 and 569. The Ultra showed them at 476 and 571.
We counted the first row of each line with at least three pixels
whose RGB channels all reached 170.
Text and layout differences remain. Among seven original gallery controls, brs-engine
had fewer changed pixels across the final full frame for
`SimpleBusySpinner` and `boundingRecttest`. These focused checks leave
the full gallery scorecard unchanged.

## Trace a preview error

For a compile error, read the terminal first. The command exits before it
starts a server. Fix the indicated source and rerun the command. Add
`--verbose` to see the JavaScript compiler stack.

For an uncaught runtime error, the terminal, Edge console and preview show
the same report. Start with the first frame, then follow its callers. Both
line and column numbers start at one. For example, this failure is in the
original component XML, including its markup.

```text
Error: roArray.missing

  at FetchRows (pkg:/components/Scene.xml:12:11)
     print items.Missing()
           ^
```

Expand **JavaScript stack** for the generated frames. A resumed Task may
only have callers inside the Task. If the server stopped or no map is
available, use the generated locations and restart the preview. Reload
the page from the new URL.

The browser sends uncaught errors to the same loopback preview server.
Reports can contain source excerpts and local paths. Review them before
sharing. This command runs independently of the Hosanna debugger and MCP.
Use its terminal or Edge console to collect the report.

### Inspect a caught error

A handled error stays in your program. Set a breakpoint inside the handler
or print the fields you need. For example, this reports the location of the
original throw even if another handler has already rethrown the error.

```brightscript
try
  LoadRows()
catch problem
  print problem.message
  print problem.number
  for each frame in problem.backtrace
    print frame.filename
    print frame.line_number
  end for
end try
```

The oldest caller comes first. The last frame is the throw site. A field
observer or resumed Task starts its own stack. The entries point to the
packaged BrightScript or inline XML, even when DevTools can show an
upstream TypeScript source. The preview requests 256 JavaScript frames in
Edge. A BrightScript call consumes several of these frames. The tested
38-frame BrightScript stack retained its oldest caller, but deeper stacks
can lose callers. If no locations are available, the array can be empty.

On a Roku Ultra 4850X running OS 16.0.4, throwing a string supplied a
`String` message and `Integer` number 40. Throwing an associative array
kept its own fields, including a supplied `roString` message and
`roInteger` number. The preview matched the device when a handler edited
and rethrew that same array. The original variable and the catch variable
both saw the edits after the handler returned. The comparison simulator
(brs-engine 2.7.4 with SceneGraph 0.7.4) kept the nested edit but lost the
top-level edit on the original variable. Text for malformed error records
can still differ from Roku.

## Task behavior

Each run starts with a copy of the component's `m`. Arrays and associative
arrays keep their internal aliases, and node handles still reach the same
nodes. A message port created in `init()` moves into the first run. The
render callbacks and later runs see `invalid` there. Create a fresh port in
the Task function if each run needs one.

On a Roku Ultra 4850X with OS 16.0.4, both `state` and `control` started at
`init`. The observer for `state` ran before the observer for `control`, with
both fields already set to `run` or `stop`. The preview follows this order
and stops a pending wait or sleep when the screen closes. Function observers
and XML `onChange` handlers use the render instance's `m`.

The [Task checks](./contribute-scenegraph.md#check-task-messages-and-cancellation)
cover concurrent runs, restarts and shared node identity. They do not model
independent OS threads, debugger rendezvous timing or large-string limits.
In `SimpleTask`, both Edge previews advance every two seconds. At 720p the
Hosanna counter is heavier and about two pixels lower than on the Ultra.

### Discover a method and observe a field

Use `FindMemberFunction` to check availability, then call the method on
the node. The query ignores case. A regular field such as `text`, a
JavaScript host name or an unsupported method returns `invalid`.

```brightscript
port = CreateObject("roMessagePort")
if FindMemberFunction(view, "observeFieldScopedEx") <> invalid
    if view.observeFieldScopedEx("text", port, ["id", "height"])
        view.text = "Ready"
        view.unobserveFieldScoped("text")
        event = port.getMessage()
        if event <> invalid then print event.getData(), event.getInfo().id
    end if
end if
```

Use the **same spelling** when removing a scoped observer. On the Ultra
4850X with OS 16.0.4, registering `TeXt` and removing `text` returned
`true` and still delivered the next event. Exact removal leaves queued
events and other components' subscriptions intact. Each event records the
requested fields at delivery. Stopping a Task removes its run's observers.

The HD `ScopedMember` probe matched all 12 log lines on both Edge
previews. Across 95 queries each on Node and Label, Hosanna matched
164 of 190 Roku results and brs-engine 2.7.4 matched 184. Hosanna
returns `invalid` for 13 unavailable methods per node, including
`threadInfo` and `getHttpAgent`.

### Check launch, dialog and guide beacons

Keep [`signalBeacon`](https://developer.roku.com/dev/docs/ifsgnodedict)
calls in your channel. The preview returns an integer and sends no
telemetry. Nodes share the result history for one launch. For example,
a Scene can start a guide and a Group can complete it.

```brightscript
print scene.signalBeacon("AppLaunchComplete")   ' 0
print group.signalBeacon("applaunchcomplete")   ' 3
print scene.signalBeacon("EPGLaunchInitiate")   ' 0
print group.signalBeacon("EPGLaunchComplete")   ' 0
```

| Code | When the Ultra returned it |
| --- | --- |
| 0 | The call succeeded. After `AppDialogInitiate`, even repeated `AppDialogComplete` calls succeeded until launch finished. |
| 1 | A guide beacon preceded `AppLaunchComplete`. |
| 2 | The name was unknown, empty or padded with spaces. Letter case did not matter. |
| 3 | A launch completion, dialog start or guide beacon had already succeeded. |
| 4 | A dialog beacon followed launch, or a completion lacked its required start. |

Two fresh Full HD launches alternated Scene and Group calls on an Ultra
4850X running Roku OS 16.0.4. Hosanna in Edge matched **33 of 33** codes
and types. The brs-engine 2.7.4 and brs-scenegraph 0.7.4 combination
matched **12 of 33**. The unchanged BrightScript-only Solid catalog control reached the
message loop after launch. These checks cover the return values and
control flow. Use a device for certification timing.

### Check an interface before using a value

`GetInterface` takes an interface name. `FindMemberFunction` takes a
method name. Both ignore case and return the interface with its Roku
spelling, or `invalid` when the preview cannot find it. Call the method
on the original value.

```brightscript
config = ParseJson(ReadAsciiFile("pkg:/config.json"))
parent = config["$extendFile"]
if GetInterface(parent, "ifStringOps") <> invalid
    print parent.trim()
end if
```

The generated Media starter uses this check before loading its parent
configuration. On the Ultra, a string read from parsed JSON reports
`String` with `Type(value)` and `roString` with `Type(value, 3)`. A string
assigned to a record reports the reverse. Both support `ifStringOps`.

For a node named `view`, either query below returns an `ifSGNodeField`
handle. The handle has no bound receiver. Calling `fields.getField("id")`
raises error 237 on the Ultra. Calling `fields.getField()`, passing an
extra node argument, or asking for `fields.getChildCount()` raises 244.
Assigning the handle to another variable does not bind it to the node.

```brightscript
fields = GetInterface(view, "ifSGNodeField")
member = FindMemberFunction(view, "getField")
if fields <> invalid and member <> invalid then print view.getField("id")
```

Three offline HD probes ran on an Ultra 4850X with Roku OS 16.0.4 and
a 1080p display. Both simulators ran in Edge 159. Each score counts
matching output lines in order, including input and result types, values
and caught error numbers. Only spacing and startup markers are excluded.

| Probe | ZIP SHA-256 prefix | Hosanna `2b888a3` | Hosanna `43dec0f` | brs-engine 2.7.4 with SceneGraph 0.7.4 |
| --- | --- | ---: | ---: | ---: |
| ValueInterfaces | `d81b7c82abd0` | 6/12 | 12/12 | 12/12 |
| ForwardCalls | `c8de888afe18` | 14/26 | 26/26 | 14/26 |
| DispatchTarget | `a96ca94ea9b7` | 4/23 | 23/23 | 6/23 |

Counting only interface results gave the earlier preview 8/12 on
`ValueInterfaces`. Two more lines differed in the input string type.
brs-engine returned error 236 for the unbound calls above.

A separate `InterfaceComponents` check (`3cc58f9b210c`) found seven
queries where brs-engine matched the Ultra and Hosanna returned `invalid`.
These were `ifString` on `roPath` and `ifArrayGet`, `ifArraySet` and
`ifArraySizeInfo` on each of `roArray` and `roByteArray`. The preview
does not yet implement the corresponding operations.

## Provide offline responses

Packaged `pkg:/` images load directly. Older samples also use external
images and XML feeds. Provide the responses in a second ZIP and keep the
original package intact. For example, put the response for
`https://example.org/posters/one.png` at `https/example.org/posters/one.png`
in the response ZIP. Use `http/` for an HTTP URL.

```bash
npx hst preview channel.zip --resources responses.zip
```

Match the full URL, including case. Only include data you can share with the
local preview. A missing image reports `loadStatus = "failed"`. A missing
offline transfer returns an empty string and response code 404.
`AsyncGetToString()` delivers an offline `roUrlEvent` to the attached port.
`SetPort(invalid)` detaches it. The emulator doesn't fetch live feeds. A sample may show an empty list if it ignores errors.

## Load a component library

Use a trusted local library ZIP with a single provider name in the
`sg_component_libs_provided` manifest entry. Point `ComponentLibrary.uri`
to a `pkg:/` ZIP or map its URL with `--resources`. The preview resolves
library script paths and manifest flags inside that package. A missing
package sets `loadStatus` to `failed` and logs a diagnostic.

For the [Roku component library example](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/utilities/ComponentLibrary),
zip the library contents with the manifest at the root. Put that ZIP at
`https/devtools.web.roku.com/SampleComponentLib.zip` inside `resources.zip`.
Zip the contents of the [original channel](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/control/ComponentLibraryTestChannel)
as `ComponentLibraryTestChannel.zip`, again with its manifest at the root.

```bash
npx hst preview ComponentLibraryTestChannel.zip --resources resources.zip
```

At `ready`, create `SampleComponentLib:LoadingIndicator` using the provider
name. The loader's XML `id` only identifies the loader. The preview shows
the gray panel, icon and buffering message. Library instances have separate
`m` values and share the screen's `m.global`. An XML field alias follows
the child field in both directions.

We checked the same library in a separate offline host on a Roku Ultra
4850X with OS 16.0.4. In the HD design, the loading group measured
280 × 144 at (710, 278) in Hosanna and on the Ultra. The reference simulator
measured 280 × 142. Browser glyphs still differ. A second host checked
two loaders and a missing ZIP. Hosanna matched all 60 device records.
The reference simulator skipped the first `loading` event and returned a
qualified subtype. The Ultra returned `LoadingIndicator`.

See [Check component scopes](./contribute-scenegraph.md#check-component-scopes)
for the full type comparison. Encrypted libraries, live downloads and
general library asset resolution remain outside these checks.

## Try the samples

Use the [original Roku UX packages](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components)
at revision `35f8dcb`. In each sample directory, zip the contents alongside
the manifest. These checks used the same ZIP and key sequence in Edge with
Hosanna and [Lv Cabral's simulator](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158)
(`brs-engine` 2.7.4 and `brs-scenegraph` 0.7.4).

We also ran seven packages with local assets on a Roku Ultra 4850X, OS
16.0.4 build 853. We checked the header, both scrolling controls, styled
text, focus targets and sprite frames against device screenshots. The
other three cases used offline replacement data in both simulators.

- **AdvancedRowList** uses replacement artwork at the original 12 portrait
  and 12 landscape URLs. From Simple Test, press Down for Mixed Aspect
  Test, Right to enter the panel, then Right four times and Down. The
  counter changes from 5 of 12 to 3 of 12. The next row keeps the visible
  column. Back, Down and Right open Markup On Focus Test. Move to check
  that the play icon and item count follow the focus.
- **TwoRowFixedFocus** uses packaged data. Right twice, Down, Right and Up
  should return to item 2 in the first list. Check the item size, highlight
  and progress text. The Ultra and Hosanna showed a blue focus rectangle
  and an updated index. The reference build moved the items but left the
  color and index unchanged in our run.
- **FloatingFocusWrap** loads five target sets through an XML `nodearray`.
  Press Right twice, Down, Up, Left three times and Right. The focus index
  starts at 0, then reads 1, 2, 2, 2, 1, 0, 24 and 0. At 1280 × 720, the
  blue 300 × 376 rectangle wraps to item 24 at x = 28. Right returns to
  item 0 at x = 220. All 69 visible rectangle bounds, including clipped
  neighbors, matched the Ultra across these nine states. Browser text was
  heavier. The reference build kept the index label at 0 and showed no
  blue highlight.
- **GridPanelExample** uses a replacement `rendergridps.xml` feed and local
  images. Move the outline between grid captions. **OverhangExample** shows
  the supplied title, Options hint and clock using browser text.
- **ScrollableTextExample** uses arrows for lines and page keys for larger
  steps. **ScrollingLabelExample** pauses, then reveals the clipped text.
  **MultiStyleLabelExample** uses its packaged fonts. Press OK and inspect
  the console for two false ellipsis flags. The first line ends with
  “create” on the Ultra and in Hosanna. The HD scroll step measured 32
  pixels in this example. Glyph shapes and the thumb artwork still differ.
- **[MaskGroup](#maskgroup-motion)** reveals a packaged poster with exponential easing.
  **MaskGroupExample** uses a replacement poster for `videopg.jpg`. Watch
  the repeating fade across the translated image.
- **SimpleAnimatedSprite** draws on `roScreen` through `roCompositor`.
  Right speeds up the four-frame cycle and Left slows it down. This tests
  bitmap sets and remote input separately from SceneGraph. The preview
  supports the file-backed regions and animations used here, with a subset
  of the BrightScript library helpers.

### Selection while a target is moving

Press **OK** while a `TargetList` moves. On the Ultra, `itemSelected` was
the integer part of the live, wrapped `currFocusItemIndex`. Moving back
from 4, we saw a position of 3.61906 and a selection of 3 while
`itemFocused` was still 4. A second OK on the same item fires another
selection callback. Holding a direction starts the next step before the
previous step's focus callback. Releasing the key lets that step finish.

We compared the [original samples](#try-the-samples) in Edge 159.0.4402.72
with an Ultra 4850X on OS 16.0.4. Both used HD scenes on an FHD display.
After nine horizontal taps, press Down, Up, hold Down for 1.2 seconds,
hold Right for 1.2 seconds, then press Left and OK 135 ms apart.

| Sample | Ultra | Hosanna `5821273854` | brs-engine `18710427` |
| --- | --- | --- | --- |
| TwoRowFixedFocus | Reports 0, lower row lands on 3 | Same values and all 31 callbacks in order | Reports 0, lower row stays at 0, 23 callbacks |
| FloatingFocusWrap | Selects 4, lands on 4 | Same values and all 28 callbacks in order | Selects 2, 34 callbacks |

TwoRowFixedFocus reads the upper list in **both** rows' observers. Its
reported 0 is the upper list's initial selection. To check the active
row, we also observed each list separately. Across 24 presses with
50–420 ms delays, Hosanna matched 24 selections, up from 15 at `b5bfbf9`,
and retained all 24 callback sequences. The pinned simulator matched
15 selections and six sequences. To repeat the checks, start each row
below on item 0 of a five-item list. Press OK after each direction,
then let the move finish before the next key. Only the last row wraps.

| Directions | Delay to OK in ms | Selections on Roku and Hosanna |
| --- | --- | --- |
| Right and Left, four times | 50, 50, 135, 135, 215, 215, 420, 420 | 0, 0, 0, 0, 0, 0, 1, 0 |
| Four Rights, four Lefts | 420, 55, 135, 215, 55, 135, 215, 420 | 1, 1, 2, 3, 3, 2, 1, 0 |
| Left and Right, four times | 80, 80, 135, 135, 230, 230, 420, 420 | 4, 4, 4, 4, 4, 4, 4, 0 |

The final blue highlights matched the Ultra to within a pixel on each
edge. The heading crops still differed on 8.36% and 6.81% of pixels,
respectively, above the strict 2% threshold. Motion also varied. Just
before OK, the lower row's item 3 reported a `focusPercent` of 0.349 on
Roku and 0.475 in this Edge run. The 15 fps HDMI recording cannot resolve
every intermediate frame. These checks leave the full sample scorecard
unchanged.

### Poster pivots

Set a Poster's `translation` to place the image and `scaleRotateCenter` to
choose the point that stays fixed as it grows. In the [Full HD check](./contribute-scenegraph.md#check-poster-pivots),
a 160 × 96 image at (120, 168) scales by (1.5, 1.25) about its center.
Its top left moves to (80, 156) in the parent. The preview used to apply
that offset twice and land at (40, 144).

Both JavaScript and BrightScript now place all eight test images and their
child markers within one pixel of a Roku Ultra 4850X on OS 16.0.4. That
includes a rotated nine-patch, a transformed parent and an alpha mask.
After interrupting a scale animation, the image stayed centered at
(240, 286) in scene coordinates.

Here is the share of foreground pixels that differed from Roku across
11 HD checkpoints. These are **offline controls** with local image feeds.
They leave the original 64-sample scorecard unchanged.

| Control | Hosanna `1b1d061` | Hosanna `491525e` | brs-engine 2.7.4 |
| --- | --- | --- | --- |
| MarkupGridExample | 7.74% | 1.01% | 2.27% |
| RowListExample | 5.28% | 1.61% | 2.33% |

The strict check still fails individual crops in both simulators.
Two of five grid crops exceeded 2% after Down and OK. All six RowList
headings and the content after the second Right exceeded 2%. Hosanna's
first heading no longer clips at the bottom, but the next extends three
pixels below Roku's. RowList motion ended 80–187 ms earlier in Hosanna
after aligning the first move. The Ultra recording sampled at 15 fps
and Edge at 25 fps. A separate custom-cell probe matched all 19 focus
and selection notifications on both simulators.

### Animated images, effects and palettes

The browser preview plays **packaged animated WebP** files. An idle
`AnimatedImage` shows its first frame. A completed pass holds its last
frame. Inspect the decoder's `state` before assuming that setting
`control` has already advanced the image. In the Ultra run below, a pause
held the current frame while the control still read `pause`. The decoder
reported `stop` on the next update.

Both Edge runs used the same HD packages as the 4850X Ultra on Roku OS
16.0.4 with a 1080p display. The columns compare each preview with Roku.
The [replay procedure](./contribute-scenegraph.md#check-animated-images-and-effects)
explains the inputs and the separate checks for fields and painted pixels.

| Observation | Hosanna | brs-engine 2.7.4 with brs-scenegraph 0.7.4 |
| --- | ---: | ---: |
| Measured parent types for the four nodes | 4/4 | 2/4 |
| Default fields and types on AnimatedImage, Effect and FloatArrayFieldInterpolator | 28/28 | 24/28 |
| Animated image state, media size and bounds at init | 5/7 | 2/7 |
| Same checks after two seconds | 7/7 | 7/7 |
| Direct fraction writes yielding all four expected corner radii | 6/6 | 2/6 |
| Animation-control rows matching state and phase, excluding opacity | 34/34 | 34/34 |

- **Timing.** Both previews arranged two row items before Roku did.
  Neither held the same WebP frame as Roku at the timed pause. The
  animation-control run's largest absolute opacity difference was 0.03
  for Hosanna and 0.02 for the reference preview. A separate white
  image at half opacity over `0x142435FF` gave RGB (137, 144, 154) on
  the device and (137, 145, 154) in Hosanna.
- **Effects.** The four radii run clockwise from the top left. At
  fraction 0.375 the Ultra and Hosanna both returned
  `[22.5, 60, 12.5, 75]`. The reference preview left the array
  unchanged on direct writes. The unmodified effect demo exercises
  nine panels including a changing corner, a padded border, an image
  fade and a radial fill. Gradient edges and text still differ.
- **Palettes.** Setting a standard message dialog's own `palette`
  overrides the scene colors. Clearing it with `invalid` restores the
  scene color. Changing the scene palette alone did not repaint the
  open dialog on the Ultra. This check covers the panel and title,
  with button behavior tracked separately.

The ZIP preview does not load Lottie documents. The 2D screen object
`roAnimatedImage` also remains unsupported. Its tint test uses a
different API from the SceneGraph node.

### Color interpolation

In `AnimationColorExample`, the rectangle fades from `0x1010EBFF` to
`0x10101FFF` and back. Both red and green rise from 16 to **38** halfway
through the fade. A linear blend of packed RGB channels would leave
both at 16. The [paired check](./contribute-scenegraph.md#check-color-interpolation)
reproduces the Roku midpoint `0x262685FF` in JavaScript and BrightScript.

The Ultra 4850X on Roku OS 16.0.4 interpolated hue directly, including
across red. Red to cyan passed through `0x7FFF00FF`. Black to pure red
held black until the red key. Starting with nonblack gray gave a gradual
fade. The preview blends saturation, brightness and alpha separately
and keeps the original packed color at each explicit key.

These are exact packed RGBA matches for 12 tracks at 18 direct fraction
writes. The probe includes uneven intervals, reversal, unequal saturation
and transparent colors. A match requires all four bytes.

| Edge 159.0.4402.72 | Exact fields out of 216 | Largest channel difference |
| --- | ---: | ---: |
| Hosanna BrightScript `2810377` | 47 | 255 |
| Hosanna BrightScript `c0e85c9` | 199 | 1 |
| brs-engine 2.7.4 with brs-scenegraph 0.7.4 | 22 | 255 |

Across those 216 writes and 1,336 timed readings replayed at the
Ultra's reported phases, both Hosanna modes agreed on all 1,552 fields.
**1,530 matched the Ultra exactly.** The other 22 differed by one level
in one or more channels. Ten of these readings were at explicit keys
where the Ultra rounded down. At three held phases both browser modes
painted identical frames. All 36 interior samples were within three
levels of the Ultra JPEGs.

On the original HD sample, center scans at all four checkpoints found
the 512 × 288 rectangle at (384, 216) on all three targets. The first
complete cycle took 5,067 ms on HDMI at 15 fps and 5,000 ms in both
Edge recordings at 25 fps. The 67 ms difference is within the existing
134 ms timing limit. HDMI clipped blue at 255 even though the upper
key was 235. Use the field readings for color and the videos for timing.
This focused replay leaves the 64-sample scorecard unchanged.

### MaskGroup motion

Run the original HD `control/MaskGroup` from the [Roku samples](#try-the-samples)
with no keys. Every three seconds the mask reveals the field image, then
hides it again. The preview applies `inOutExpo` to the whole animation
before looking up the vector keys. At 1,200 ms the eased fraction is
0.125 and the horizontal offset is −50 px. It reaches +300 px, reverses
and passes −50 px again at 1,800 ms. Only the offset holds between
**eased** fractions 0.3 and 0.7. The separate `MaskGroupExample` uses
linear motion and the offline replacement for `videopg.jpg`.

On the preview’s FHD display, an HD channel draws the decoded mask at
two-thirds of its FHD dimensions. Each zero size axis uses the bitmap’s
intrinsic size before scaling. The offset stays in scene coordinates.
The bitmap width and height fields still report the original pixel count.

#### Sample scorecard

In Hosanna `65316686`, scene creation stopped at `Main` line 7. In the
comparison with Hosanna `38133d2e59`, both previews revealed and hid
the poster five times. **Both remain partial**. Neither earns a
combined pass for this sample in the set of 64.

| Original MaskGroup, 1280 × 720 | Roku Ultra 4850X | Hosanna | brs-engine 2.7.4 |
| --- | --- | --- | --- |
| Visible duration | 600 ms | 520 ms | 680–720 ms |
| Opening / closing | 67–200 / 67–200 ms | 80–120 / 120 ms | 160–200 / 120–160 ms |
| Time at or above 90% of peak | 267–333 ms | 280–320 ms | 360 ms |
| Start-to-start interval | 2,933–3,067 ms | 3,000 ms | 3,000 ms |
| Hidden interval | 2,333–2,467 ms | 2,480 ms | 2,280–2,320 ms |
| Largest hidden-interval error | Reference | 147 ms | 187 ms |
| Peak warm pixels out of 15,000 | 9,479–9,516 | 8,833–8,849 | 8,817–8,836 |
| Warm area at peak, inclusive x relative to poster | 16–299 | 24–299 | 20–299 to 24–299 |
| Largest right-edge error in paired visible frames | Reference | 80 px | 124 px |

The same ZIP (SHA-256 prefix `9a83434394b8`) ran on Roku OS 16.0.4 and
in Edge 159.0.4402.72. Five 2,200 ms waits followed the first checkpoint.
All targets used a 1080p display profile. The HD package drew a 1280 × 720
scene. We checked the brs-engine scene buffer and canvas at every checkpoint.
The Ultra HDMI capture ran at 15 fps and both Edge recordings at 25 fps.
One frame from each spans 107 ms.
Align the first reveal once and sample every cycle at 0, 150, 300, 450
and 600 ms, then check the hidden interval at 750, 1,500 and 2,250 ms.
Both previews exceeded the gallery’s 134 ms timing limit and 6 px
movement limit. The largest hidden-interval error for Hosanna was
107 ms in a previous run and 147 ms here, a difference of one Edge frame.

Count a reveal when the 300 × 200 poster at (60, 30), reduced to
150 × 100, has at least 950 pixels with red above 110, green above 65
and red more than 42 above blue. Opening and closing span that threshold
to 90% of each peak and back. A blank frame alone cannot prove a match.

A longer recording showed two freezes in the Ultra feed at 7.2–7.6 s and
39.6–41.0 s. Across all 15 cycles the largest hidden-interval errors were
1,387 ms and 1,547 ms for Hosanna and brs-engine. Within the ten continuous
cycles between freezes (4–13), both previews missed by up to 147 ms.
The recording cannot distinguish dropped capture frames from a device stall.

**Direct screenshot comparison.** The Ultra took 1,044–1,051 ms to return
each screenshot. Browser requests took 15–42 ms. The fourth checkpoint
caught the fully revealed poster on Roku, a hidden one in Hosanna and a
partial one in brs-engine. Respectively 98.39% and 80.20% of poster pixels
differed from Roku by more than 24 in any RGB channel. These checkpoints
sample different phases, so use stationary controls to isolate rendering.

| Separate stationary controls | Ultra | Hosanna | brs-engine |
| --- | --- | --- | --- |
| Mask extents within 3 px across HD and FHD | 48 cases | 48 / 48 | 23 / 48 |
| Pixels differing at x = 0 | Reference | 0.06% | 43.13% |
| Pixels differing at x = +300 | Reference | 2.52% | 10.61% |

The RGB limit is 2%. Before scaling the mask, Hosanna differed on 42.46%
at x = 0. At +300, Hosanna and Roku now both show 8,909 warm pixels, with
residual color differences. These controls do not count as sample passes.

A separate offline probe ran linear and exponential tracks together.
All three targets reported running, paused, running and stopped, with
no position change across the pause. The linear track predicted the offset to
within 0.004 px across 286 readings each on the Ultra and Hosanna. The
largest error in brs-engine was below 0.195 px across 285 readings.
The original sample logs no animation state. Run `node test/brs-preview/run.mjs` in a bootstrapped
checkout to check mask sizes, both directions, repeat, pause, resume and stop.

## Stock keyboard and text entry

Use the arrow keys and Enter in the browser. On either stock keyboard, try
Right, Down, OK, Left, OK, Right, Up, OK. The same keys enter different text.

| Original sample | What to check in the preview | HD bounds | FHD bounds |
| --- | --- | ---: | ---: |
| `KeyboardExample` | Start on Shift. Right reaches `a`, Down reaches `h`, and Left reaches Space. The result is `h a`. | 942 × 302 | 1416 × 452 |
| `MiniKeyboardExample` | Start on `a`. The six columns put `g` to the left of `h`. The result is `hgb`. | 390 × 470 | 584 × 704 |
| `PinPadExample` | Right and Down move from 1 to 2 to 5. OK fills one of six masked slots. | 272 × 300 | 408 × 450 |
| `TextEditBoxExample` | The full hint remains visible on a translucent strip with no active caret. | 370 × 48 | 555 × 72 |

The table gives the **default node sizes** from a separate Roku probe.
The original TextEditBox sets its own width of 780 in HD. Hiding the
keyboard or PIN display subtracts 48 px in HD and 72 px in FHD.
The full keyboard wraps horizontally. Its seven letter columns, three numeric
columns and side actions occupy four rows at 56 px intervals in HD.
MiniKeyboard stops at the outer edges. Its bottom row contains Clear, Space
and Backspace. Going down from `0` to Backspace and straight back up
returns to `0`. PinPad has four rows spaced 55 px apart. In a longer
synthetic run on all three targets a seventh digit left six dots,
Backspace left five and Clear emptied the display.

When scripting the keyboards, observe both `text` and
`textEditBox.cursorPosition`. Inserting a character with OK on Keyboard
updates the parent text, the child text and then the cursor. MiniKeyboard
updates the cursor first. In Hosanna `8c956583e2`, a separate probe matched
the Ultra’s 202 trace lines across launch and 124 key presses, including
unhandled edges, Shift, deletion, cursor moves and PIN lengths. The HD and FHD
field probes each matched all 86 lines. Run
`node test/brs-preview/run.mjs` for focused regressions.

### What still differs

On the [four original packages](./roku-sample-scorecard.md#stock-input-rerun),
the settled highlight edges in Hosanna were within one scene pixel of
Roku’s. For example, focus on `h` in Keyboard covered (313, 317),
82 × 78 in Hosanna and 82 × 77 in the Ultra still. In brs-engine it
covered (317, 327), 70 × 62. The TextEditBox hint is darker on the
Ultra than in brs-engine. Font metrics and key artwork still differ in
Hosanna. The ZIPs log no field callbacks. Their event order remains
unmeasured.

For MiniKeyboard’s first Right and Down moves, the Ultra showed two
intermediate frames per move at 15 fps. At 25 fps Hosanna showed three
and brs-engine jumped to the next key. Align the recordings once on
the first Right and sample the moving edge at the nearest frames to
25%, 50% and 75% of each Roku move. The largest differences were **6 px
in Hosanna** and **17 px in brs-engine**. The visible moves took 133 ms
on Roku and 160 ms in Hosanna. Irregular HDMI capture intervals prevent
a timing verdict across all three controls.

To repeat the original journeys, follow the [gallery capture steps](./contribute-scenegraph.md#refresh-the-sample-scorecard)
for `KeyboardExample`, `MiniKeyboardExample`, `PinPadExample` and
`TextEditBoxExample`. Use synthetic input and remove any system pairing
prompts from shared screenshots.

## Dynamic keyboards and local text entry

In a channel that uses `DynamicKeyboard`, focus the keyboard and watch
`keyGrid.keyFocused` and `text`. Right, Down and OK enter `h`. With
`textEditBox.maxTextLength = 2`, two more OK presses leave `hh`. The
third selection still fires `keySelected`. Left, Down and OK delete one
character. On deletion the cursor changes before the text. The grid owns
focus and an unhandled boundary key can reach the parent.

| Node | HD bounds | FHD bounds | What to check |
| --- | ---: | ---: | --- |
| `DynamicKeyboard` | 912 × 292 | 1368 × 436 | Horizontal wrap, Shift, Caps Lock, symbols and accents |
| `DynamicMiniKeyboard` | 384 × 488 | 576 × 730 | Start on `a`. Left bubbles to the parent. |
| `DynamicPinPad` | 324 × 268 | 495 × 400 | Four masked slots by default |
| `ParentalControlPinPad` | 272 × 300 | 408 × 450 | Move focus without invoking a verification service |
| `VoiceTextEditBox` | 370 × 54 | 555 × 79 | Standalone hint, local buffer, cursor and masking |

The measurements come from an Ultra 4850X running Roku OS 16.0.4.
The four dynamic keyboards expose `keyGrid` and `textEditBox`. A
`DynamicCustomKeyboard` takes its layout from the packaged JSON at
`keyGrid.keyDefinitionUri`. Set `hideTextBox` to remove the edit strip
and gap, 68 px at HD or 100 px at FHD. The parental pad keeps only a
masked count. No microphone, account or parental PIN verification service
runs in a channel preview.

### What the probes measured

[Replay the input checks](./contribute-scenegraph.md#check-dynamic-input)
with the same package, resolution and keys on each target. Hosanna
`5f3373c` and brs-engine `1871042` ran in Edge 159. At the first FHD
custom width checkpoint, the bright focus area measured 80 × 80 px at
(147, 217) on the Ultra, 83 × 83 at (146, 216) in Hosanna and 91 × 91 at
(141, 201) in brs-engine. The three fixed 120 px keys left unused space
on all three targets.

| Probe | Ultra | Hosanna | brs-engine |
| --- | --- | --- | --- |
| Dynamic keyboard modes | 74 lines through Shift at step 31 | Same 74 lines | Same 74 lines |
| Key selection return values | 65 lines | Same 65 lines | 67 lines. Also called the handler on the full and mini keyboards. |
| Vertical text anchor | Three custom backgrounds with height 38 and default height 72 | Same four heights | Custom height 36 and default height 72 |
| Full keyboard focus on `h` at HD | 65 × 62 at (301, 246) | 66 × 62 at (301, 246) | 69 × 63 at (309, 247) |

The focus rectangles describe still frames. They do not measure motion.
Fonts, key artwork, suggestion popups, the private children of the voice
box and the precise focus path inside the parental pad remain incomplete.
The combined voice and pad probe stopped in brs-engine when it tried to
inspect the parental pad's first child. That blank frame leaves its
subsequent checks unmeasured.

## Legacy dialogs

Set `scene.dialog` to a `Dialog`, `KeyboardDialog`, `PinDialog` or
`ProgressDialog`. Use Back to dismiss it. With `optionsDialog` set,
Options also dismisses the dialog. On a stock PIN dialog, Options toggles
the highlight without changing the selected key. Enter a synthetic digit
only. The browser keeps the slot masked and uses no password field.

These measurements come from the [four original HD examples](./roku-sample-scorecard.md#legacy-dialog-rerun)
on a Roku Ultra 4850X running OS 16.0.4. Sizes describe the visible
background artwork in scene pixels. A dialog's reported `width` alone
doesn't give the size of its input surface.

| Dialog | Roku artwork | Hosanna artwork | What to check |
| --- | ---: | ---: | --- |
| Dialog | 690 × 190 | 690 × 190 | Information icon, title, divider, left-aligned message, Options, then OK to reopen |
| PinDialog | 660 × 470 | 660 × 469 | Right and Down move focus to 5. OK fills one of four slots. The hint stays below the keypad. |
| KeyboardDialog | 1013 × 473 | 1012 × 473 | Right and Down move from Shift through `a` to `h`. OK inserts `h` and Back restores the prompt. |
| ProgressDialog | 690 × 214 | 690 × 214 | The 80 px ring turns clockwise. The sample sets `close` after three seconds. |

A separate instrumented control at HD and FHD checked fields the originals
don't log. The Scene retained focus while each dialog was in the focus
chain. Entering `h` notified the dialog, keyboard and edit box of the text
change, then notified the cursor observer. The PIN length changed on the
dialog before the pad. Timer dismissal reported `close = true` followed
by `wasClosed` with an invalid payload.

Hosanna `3351e5a` matched 161 trace lines at each resolution after
normalizing case, spaces and rounding coordinates to two decimal places.
The pinned brs-engine reported `true` for `wasClosed` and omitted the
initial PIN focus notifications. The [paired browser check](./contribute-scenegraph.md#check-legacy-dialogs)
also exercises ordinary JavaScript. Arbitrary button layouts,
`StandardDialog` variants and the Roku OS phone notification are separate
from this comparison.

## Standard dialogs

Use `StandardMessageDialog` for messages and actions. For a custom layout,
extend `StandardDialog` in XML and add title, content, side card and button
areas. Set `initialFocus` to the ID of the area that should receive keys
first. Assign the dialog to `scene.dialog` when ready.

These controls use the same browser nodes for JavaScript and compiled
BrightScript. On a Roku Ultra 4850X running OS 16.0.4 we saw the following
behavior.

- The first button reported `buttonFocused = 0` twice as the dialog
  opened. With a disabled middle action, Down moved from 0 to 2 and
  stopped there. Each OK press sent one `buttonSelected` event, even
  when the index stayed the same. The app decides when to close.
- Back dismissed the message and input dialogs. Options dismissed a
  message with `optionsDialog = true`. Back left a
  `StandardProgressDialog` on screen. Set its `close` field to finish.
- A closed dialog reported `wasClosed` with an invalid payload. The
  caller handled the next key even when the detached node still
  reported `isInFocusChain() = true`. A replacement assigned inside
  `wasClosed` disappeared when the original dismissal finished.
  Open the next dialog on a later event.
- The keyboard accepted Right, Down, OK as `h`. The PIN example tested
  navigation and cancellation without entering a PIN.

The [paired checks](./contribute-scenegraph.md#check-standard-dialogs)
use the following measured HD panel sizes. They check the outer panel
within two design pixels for position and size. Text and software
keyboard artwork can differ.

| Example | Roku width × height | What to check |
| --- | --- | --- |
| Custom download panel | 842 × 574 | Three lines of text, numbered bullets, side card and progress from 35% to 73% |
| Custom settings panel | 692 × 360 | Two text styles, app rectangle and a checkbox updated by its observer |
| StandardMessageDialog | 692 × 449 | Message, bullets, extended actions and repeated OK |
| StandardKeyboardDialog | 1030 × 542 | Prompt, typed text, buttons and Back |
| StandardPinPadDialog | 504 × 518 | Masked slots, navigation, highlight and Back |
| StandardProgressDialog | 692 × 222 | Busy indicator, message and timed close |
| Graphic above three radio cards | 692 × 573 | Centered or right-aligned 216 × 74 artwork |
| Smaller graphic above three radio cards | 692 × 554 | Left-aligned 162 × 55 artwork with the second card selected |
| Custom keyboard | 1030 × 573 | Up moves from the first button into the keyboard |
| Disabled first extended action | 692 × 354 | First action starts highlighted. Down reaches the second. |
| Options message | 692 × 206 | Options closes the dialog without an action |

The original [Roku standard dialog sample](https://gitlab.com/rokudev/standard-dialog-framework/-/tree/e11911d11e8d581bc4a1a0521f9d61d3bbfb97a4)
exercised message, keyboard, PIN, busy and determinate progress at FHD.
The preview matched all 20 recorded app log lines for those five paths.
On a longer run, the tenth menu entry requested `CustomItems` but its XML
declared `TwoColumnCustomItemExample`. Both Roku and the preview stopped
there. The custom settings control above tests a separate example.

For grouped choices, put `StdDlgActionCardItem` children with
`iconType="radiobutton"` inside `StdDlgItemGroup`. The group starts with
`selectedIndex = 0`. In the sample's twelfth menu entry, Up from the
first button entered the first card. Moving focus left the selection
alone. OK selected the focused card, cleared the old indicator, set
the new indicator and then notified `selectedIndex`. Repeating OK
sent the card and index events again without toggling the indicators.

`StdDlgGraphicItem` starts with a Poster child, left alignment and zero
width and height. Set `graphicUri`, `graphicWidth`, `graphicHeight` and
`graphicAlign` for packaged artwork. In the HD control, the three
573 × 66 cards had 10 px gaps. The graphic and cards were within one
design pixel of the Ultra. Check text and icon appearance separately.

In the [16-checkpoint HD replay](./contribute-scenegraph.md#check-standard-dialogs),
Hosanna `77a2026` matched all 60 construction, focus and event lines.
Of 99 panel, artwork, group and card rectangles, 45 matched exactly
and the rest differed by one pixel. All 99 focus flags matched. This
comparison excludes private label and divider geometry. The pinned
brs-engine `1871042` run stopped on the missing Poster child. In the
original FHD sample, it showed the checkbox and buttons but omitted the
three radio cards. The Ultra and Hosanna showed all three.

Extend `StandardDialog` for a custom dialog. It reports
`isSubtype("DialogBase") = true`. On this Ultra, constructing
`DialogBase` or an XML component extending it returned `invalid`. A
literal `<DialogBase/>` stopped XML loading before the scene's `init()`.
Earlier siblings remained visible.

The preview draws some internal decoration without exposing Roku's
private children. Title icons, long action stacks, custom fonts and
precise scrolling motion still need more comparison. With no translation
table, `tr()` returns the source string, including placeholders.
The preview does not yet load translation tables.

## Local video and transport controls

A `Video` node can play a silent, packaged H.264 MP4 in Microsoft Edge.
Set `ContentNode.url` to a `pkg:/` path, assign `video.content` and set
`video.control` to `"play"`. The browser must be able to decode the file.
A channel cannot use this path for network streams, DRM or live playback.
The existing JavaScript app player keeps its playlist and streaming adapters.

With focus on Video and the UI enabled, press Play to pause. Right moves
the preview and OK commits it. On an Ultra 4850X running OS 16.0.4 and
in Hosanna, the bar became visible before `paused`. The HD bar started
at (68, 632). A 24-second clip showed `0:05` elapsed and `0:18` remaining.
Right changed the labels to `0:07` and `0:17` while playback stayed paused.
A hidden bar retained its last labels. A script pause without focus left
them at `0:00`. Thumbnail selection, live seek windows and long holds
remain unverified. An internal BIF slot does not establish support for
a standalone `BifDisplay`.

The [offline transport check](./contribute-scenegraph.md#check-local-video)
compares both browser hosts. An additional HD control used the same
24-second MP4 package on the Ultra and both simulators in Edge 159.
Each of 11 OK presses logged the state, position and duration before
applying the next action. Hosanna `8b05077` matched all 11 records and
the sequence of 16 state events. The pinned brs-engine 2.7.4 with
brs-scenegraph 0.7.4 matched eight records and emitted eight state events.

| Check | Ultra and Hosanna | Remaining difference |
| --- | --- | --- |
| Standalone progress | Four Poster children. 25% of a 360 × 12 bar filled 90 × 12. | Custom track artwork and all colors need device checks. |
| Mark edits | A 12-child bar changed to 10, 14 and 12 children. The elapsed Label moved from index 8 to 6 and stayed there. | Some artwork bounds and font widths differ. |
| Seek and finish | Seeking from pause resumed playback. The last reported second was 23. | On the reverse seek the Ultra still reported 16.5 in the buffering and playing callbacks. Hosanna already reported 4. |
| Missing file and retry | Error code −3 preceded `error` and `finished`. A valid retry cleared the code before `playing`. | The reference simulator omitted the two error-code notifications. |

The developer screenshot left the Ultra's video plane black. A separate
1280 × 720 HDMI capture at 15 fps verified the decoded clock. It cannot
establish single-frame timing or pixel parity.

## Display and scene coordinates

Read `scene.currentDesignResolution` for the
[manifest's design resolution](https://developer.roku.com/dev/docs/specifying-display-resolution).
The preview models an Ultra with a Full HD display. `GetUIResolution()`
reports 1920 × 1080 even when the scene uses HD coordinates. We measured
the following cases on that device.

| Manifest line | Scene size |
| --- | --- |
| No entry or `ui_resolutions=hd` | 1280 × 720 |
| `ui_resolutions=fhd` or `ui_resolutions=hd, fhd` | 1920 × 1080 |
| `ui_resolutions = hd, fhd` | 1280 × 720 because the key ends with a space |

Resizing the browser scales the stage and preserves scene coordinates.

### Read the display profile

On an Ultra 4850X running Roku OS 16.0.4, an HD scene and an FHD scene
both reported `GetVideoMode() = "1080p"` and `GetModelType() = "STB"`.
`GetDisplayMode()` followed the scene instead, returning `720p` and
`1080p` respectively. The default BrightScript preview reproduces those
values. The existing `?device=rokuhd` preset selects a simulated HD
output. The channel manifest still controls the scene coordinates.

`GetSupportedGraphicsResolutions()` returns SD (720 × 480), HD (1280 × 720)
and FHD (1920 × 1080) in that order. Only the active entry has both
`ui` and `preferred` set. With the default FHD output you can therefore
read `FHD` from the following loop even when the app lays out at HD.

```brightscript
device = CreateObject("roDeviceInfo")
for each mode in device.GetSupportedGraphicsResolutions()
    if mode.ui then print mode.name
end for
```

The browser uses local capability fixtures for Roku presets. The measured
setup reported connected HDMI, inactive HDCP 2.2 and positive decode
results for H.264, HEVC Main level 5.1 and VP9 profile 0. The simulator
models those queries and returns `false` for unknown codecs.
`GetDrmInfoEx()` omits PlayReady and supplies an empty Widevine record.
The preview checks the record types only. It does not query a license
server, reproduce the device's private fields or establish playback support.

The same HD and FHD probes in Edge with brs-engine 2.7.4 and
brs-scenegraph 0.7.4 reported `TV`, unboxed `Boolean` codec results and
a PlayReady record. The Ultra and Hosanna returned `STB`, `roBoolean`
and `Invalid` respectively. These checks cover device setup only.

## Roku comparisons

The [shared checks](./contribute-scenegraph.md#replay-a-probe) ran on
January 1, 2027 in Microsoft Edge with Hosanna and brs-engine 2.7.4
plus brs-scenegraph 0.7.4. Both previews used the same packages. We
built the [constructor probes](./scenegraph-scenarios.md#constructor-packages)
and [page replacement tests](#returning-to-a-replaced-page). We also ran
unchanged packages from [Lv Cabral’s probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
The recorded device behavior takes precedence when the two previews disagree.

For original Roku packages, open the [64-sample scorecard](./roku-sample-scorecard.md).
It compares visual results, behavior and timing with a physical Ultra and
keeps [later measurements](./roku-sample-scorecard.md#later-measurements) separate.

### Tested at launch

The first row compares construction for a fixed set of 72 names. It includes
one unmeasured case in both denominators. Other rows count ordered log
entries matching Roku, except for the last row, which measures six blue bars
on page 1. The scene size describes the browser run. The recorded
resolution is unknown for the observer, subtype, child and field checks. Most traces came from an Express 4K+. The subtype
trace came from a 3930X.

| Probe | Scene | Roku OS | Hosanna | brs-engine |
| --- | --- | --- | ---: | ---: |
| [Tracked constructors](./scenegraph-scenarios.md#constructor-results) | HD | 16.0.4 | 29 matches + 14 base / 72 | 39/72 |
| [Launch, dialog and guide beacons](#check-launch-dialog-and-guide-beacons) | FHD | 16.0.4 | 33/33 | 12/33 |
| [Focus return](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/setfocus-return-probe) | HD | 16.0 | 13/13 | 12/13 |
| [Focus chain](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/focus-flag-probe) | HD | 16.0 | 20/20 | 11/20 |
| [Observer changes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/observer-dispatch-mutation-probe) | HD | 16.1 | 16/16 | 16/16 |
| [Node ancestry](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/group-subtype-hierarchy-probe) | FHD | 16.0 | 58/58 | 37/58 |
| [Child operations](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/move-child-probe) | FHD | 16.1 | 279/279 | 269/279 |
| [Field conversions](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/field-coercion-probe) | HD | 16.1.4 | 2,400/2,400 | 2,158/2,400 |
| [Float field reads](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/float-field-read-paths-probe) | HD | 16.1.4 | 51/51 | 43/51 |
| [Component function results](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/callfunc-result-type-probe) | FHD | 16.1.4 | 152/152 | 137/152 |
| [Nodes in copied containers](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/node-container-copy-probe) | FHD | 16.0.4 | 108/108 | 89/108 |
| [Clones and references](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/clone-and-setref-probe) | FHD | 16.0.4 | 78/78 | 62/78 |
| [Text markers](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/text-fitting-probe) | FHD | 16.1.4 | 6/6 | 6/6 |

- In focus case F, Roku and Hosanna focused the selected button. The
  reference engine focused the group. A `setFocus` return value alone
  cannot tell you which node receives the next key.
- The observer and subtype checks ignore the model and OS in the boot line.
  The [clone check](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/clone-basetype-probe) separately verifies
  66 values against the published results for cases D0 through D6.
- Field conversions include the four write paths, large-number strings
  and bitmap dimensions. The two fallback rectangles also matched.
- [Float field reads](./contribute-scenegraph.md#check-numeric-fields)
  compare render, port and Task results in order within each group.
  The pinned simulator emitted 52 records, including an extra observer
  callback. Seven Task reads through `getFields()` had the wrong types.
- Both previews matched the six text markers with zero pixels of error.
  [Check the glyphs separately](#text-size-and-wrapping).

### Creating children with update

`group.update({ children: [record] }, true)` reads `subType` without regard
to case, even when the record uses `SetModeCaseSensitive()`. If two keys
differ only in case, the last **inserted** spelling wins. Assigning a new
value to an older spelling keeps its original place. The input record
retains both keys.

An absent or non-string subtype inherits the owner's type. An empty
string or unknown name skips that child. Existing children stay in
place. Reusing one record in the same update moves its node to the last
parent. Using that record in a later update creates a new node.

We compared the [same HD scenes](./contribute-scenegraph.md#check-child-records)
on a 4850X running Roku OS 16.0.4 at 1080p and in Edge 159 on January 2,
2027. The counts compare ordered results with Roku.

| Check | Hosanna at `7c71c08` | Hosanna at `ae45557` | brs-engine 2.7.4 |
| --- | ---: | ---: | ---: |
| UpdateChild, type and dimensions | 1/4 | 4/4 | 4/4 |
| MergeChildren, appending with and without new fields | 12/20 | 20/20 | 16/20 |

All three 180 × 90 fills appeared in both previews after the fix.
The lower caption occupied 211 × 20 pixels on Roku and in Hosanna,
and 226 × 21 in brs-engine. Both previews started one pixel lower.
In MergeChildren, conflicting type keys produced two extra rectangles
per row in brs-engine. Roku and Hosanna drew two rectangles per row.

One separate difference remains. A `ContentNode` counted three
non-content children on the Ultra but returned `invalid` when reading
each one with `getChild()`. Hosanna returned three live handles.
brs-engine matched Roku for those reads.

### Fields with method names

A component can declare a field named `keys` and still call `keys()`.
In BrightScript, `node.keys[0]` reads the first entry in the field.
`node.keys()` returns the field names as an `roList`. The same distinction
applies to `node.count` and `node.count()`. JavaScript callers can use
`getField("Keys")` and `setField("Keys", value)` while keeping `Keys()` callable.

On January 2, 2027, we compared two HD probes and two unchanged Roku Solid
SDK 2.20.0 channels at 1080p in Edge with an Ultra 4850X on OS 16.0.4.
The probe counts compare ordered output, including callback names and types.
The Solid rows show the last selection after three key presses and releases.

| Case | Ultra | Earlier Hosanna | Hosanna | Pinned brs-engine |
| --- | --- | --- | --- | --- |
| XML fields | 20 lines | 4/20 | 20/20 | 19/20 |
| Dynamic fields | 20 lines | 0/20 | 20/20 | 14/20 |
| Key handler | Inner released OK | Outer | Inner | Inner |
| Dynamic component | Label B | Rectangle A | Label B | Label B |

At that revision both previews differed from the Ultra in background
color. The [Scene background replay](#scene-backgrounds) records the later
fix. Text clipping also varied. The [replay steps](./contribute-scenegraph.md#check-field-and-method-names)
separate those visual differences from the handler and selection checks.

### Node identity and references

Use `a.isSameNode(b)` to check whether two handles reach the same live
SceneGraph node. Use `CreateObject("roUtils").IsSameObject(a, b)` to check
whether they are the very same handle. Assigning `b = a` preserves both.
Calling `findNode` again gives a fresh handle to the same node.

A copied container isolates changes to its own data. Nodes inside it keep
their fields and callable component state. On the render thread, `setRef`
stores an associative array by reference and `getRef` returns that array.
A normal field read still returns a snapshot. A normal write replaces the
reference. Main and Task cannot use the render thread’s reference access.

On January 2, 2027 we replayed the two original packages in Edge against an
Ultra 4850X at 1080p. Hosanna went from 38 to 186 matching observations out
of 186. The pinned simulator matched 151. The [ordered checks](./contribute-scenegraph.md#check-node-identity-and-references)
separate Main and render results. These are behavioral measurements.
Two additional cases still differ from Roku in both previews. Calling a
native method through a computed key succeeds where Roku raises error 224.
Returning a component’s own `m.top` through `callFunc` can also give the
wrong node identity.

### Text size and wrapping

Run the unchanged [Roku Label example](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components)
in HD. The title should be centered in a 512 by 44 box. On an Ultra 4850X
running Roku OS 16.0.4 with a 1080p display, the first and last bright
pixels in the HD screenshot were at x = 456 and 821, y = 348 and 365.
Hosanna matched those four edges. With each color channel at least 170,
Roku had 2,079 bright pixels and Hosanna had 2,284. Matching bounds can
still hide a different stroke weight.

The [four typography probes](./contribute-scenegraph.md#check-text-layout)
compare ordered records with the Express 4K+ traces on Roku OS 16.1.4.
Both simulators ran the original FHD packages in Edge. The comparison
uses brs-engine 2.7.4 with brs-scenegraph 0.7.4. The earlier Hosanna
column uses `a3ab24f1e2`. Missing records count against the total.

| What the probe records | Earlier Hosanna | Hosanna | brs-engine |
| --- | ---: | ---: | ---: |
| Monospace cells and ellipsis state | 2/41 | 41/41 | 26/41 |
| Font names, sizes, case and fallback | 0/80 | 80/80 | 13/80 |
| Label and MultiStyleLabel bounds and truncation, 16 pages | 166/381 | 381/381 | 158/381 |
| Three text-fitting pages and measured widths | 3/5 | 5/5 | 3/5 |

Check the frames as well. On page 2, both Roku and Hosanna first fit
`Café...` at 124 pixels with either spelling of the accent. The pinned
engine needed 125. At 130 pixels on page 3, both Roku and Hosanna kept
four accented letters before the dots on the second line.

A separate Ultra test measured 432 strings across HD and FHD. Exact width
matches rose from 17 to 411, and height matches from 144 to 432.
Mean absolute width error fell from 8.04 to 0.05 scene pixels. The pinned
engine matched 23 widths and 48 heights with a mean width error of 9.23.
Only 54 strings were visible. Their mean ink-width errors in HD and FHD
were 0.7 and 0.6 pixels in Hosanna, and 5.4 and 7.8 in the pinned engine.
These are separate measurements from the 64-sample scorecard.

- Use a named font on `Label.font`, or an XML `Font` child with
  `role="font"`, a packaged TTF or OTF URI and an explicit size.
  A missing file leaves the label blank. Edge uses its own system
  face for named fonts. Glyph shapes, weight and non-Latin fallback vary.
- The HD [invalid-font probe](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/font-invalid-probe)
  matched 29 of the first 33 label records in Hosanna and 11 in the
  pinned engine against a Streaming Stick on OS 15.3.4. Four Label widths
  differed in Hosanna. The later control and Task cases remain outside
  this comparison. That run stopped at Video before local playback support landed.
- `InfoPaneExample` wraps both paragraphs into the same eight lines
  as the Ultra. The first bright pixel of each line was within one
  vertical pixel. Artwork and the right edge of each line still differ.
  Test custom backgrounds, icons and mixed bullet styles on the device.
- `EventObserverExample` matched the vertical text bounds at seven
  checkpoints. The horizontal animation phase differed.

#### Wrapped labels when a font arrives

On the Ultra 4850X (OS 16.0.4, 1920 × 1080), a 27 px Medium system
font needs 29 px per line. In a 620 × 104 Label, three lines fit at
8 px spacing and only two fit at 9 or 12 px. With the Media starter
description, the second line ends in `slow down a...`. An explicit
`ellipsizeOnBoundary` stops at `slow down ...` instead.

The eight layout cases varied height, spacing and `maxLines` in
`HeroRows` (SHA-256 prefix `d8fb33875e5f`). Both Hosanna modes at
`72ade6892e` matched all eight painted line counts in Edge
159.0.4402.72. The pinned brs-engine matched seven and showed an extra
line at 9 px. At 12 px the second line ended 618 px from the label
origin on Roku, 616 px in BrightScript preview, 614 px in JavaScript
and 600 px in brs-engine. JavaScript uses the single ellipsis glyph by
default. The native channel uses three dots.

The unmodified Media starter held two lines across five normal
JavaScript starts and three with font responses delayed by 520, 800
and 970 ms. Previously four of five normal starts and none of the
delayed starts did. This checks the starter's JavaScript workflow.
The BrightScript measurements used small native channels.

A second FHD package (`FontDelayed`, `6547563e6e78`) assigned a shared
packaged font after 900 ms. Right switched it to bold, Left restored
regular and Down gave one label its own font and the other a
missing file. Twelve labels covered different text, hard breaks,
boundary cuts and custom ellipses. In the four settled screenshots,
all three browser runs matched all 48 line counts. The largest
difference on any edge of the 88 visible line boxes was 5 px in
both Hosanna modes and 74 px in brs-engine. We measured the first
and last bright pixels in each line on black, using grayscale above
90 and at least two pixels per scanline. Stroke weight still differs.

Check the fields separately. A missing font painted nothing on the
Ultra but returned `numWrappedLines = 1` and `isTextEllipsized = false`
after layout. Both fields matched on all 60 settled BrightScript
reads and all 48 JavaScript reads. The pinned engine returned
`invalid` for the line count and matched 52 of 60 ellipsis flags.
The device initially reported zero lines inside `init()`. The
preview can resolve the field synchronously. The
[paired test](./contribute-scenegraph.md#check-text-layout) checks
the settled result. These measurements are separate from the gallery
scorecard.

### Muted Audio and SoundEffect

For a channel ZIP, set `Audio.content` to a `ContentNode` with a packaged
MP3 URL. Set `SoundEffect.uri` to a packaged WAV path. Set
`Audio.mute = true` and `SoundEffect.volume = 0` **before** playing
either node to check callbacks silently. An unmapped network URL fails
locally. Closing the scene releases players, including detached nodes.

On an Ultra 4850X running OS 16.0.4, the two nodes started at
`control = "none"` and `state = "none"`. Audio reported 27 fields,
including a zero notification interval. SoundEffect reported nine fields,
including volume 50. Edge reproduced the following events in the
[offline replay](./contribute-scenegraph.md#check-offline-audio).

| Action | Observed result |
| --- | --- |
| Play, pause, resume | Audio reported `buffering`, `playing`, `paused`, then `playing`. |
| Stop and play again | `stopped` preceded the stop control callback. Replay reset position to zero. With one-second notifications, the eight-second track finished at the last reported position of seven. |
| Repeat a muted effect | Each play reported `playing` before the control callback. Stop and natural completion left that field at `playing`. Clearing the URI reset load status and state to `none`. |
| Start six muted effects together | Five reported `playing`. The sixth reported `toomanysounds`. |
| Request missing files, then restore them | Audio reported error code `-3`, `error`, then `finished`. Successful playback cleared the code. SoundEffect reported `failed` then `notready` on play, and `ready` on restoration. |

The default position cadence and the first updates after seeking can
differ. Seeking to five seconds produced a brief four on the Ultra.
Edge advanced from five. Output routing and device volume control are
unavailable. Audible mixing, streaming and other codecs remain unverified.

### Timer control and callbacks

A new `Timer` reads `control = "none"`, `duration = 1` and
`repeat = false`. Every control write notifies observers, including
a repeated command. Writing `"START"` restarts the countdown and reads
back as `"start"`. Both `"none"` and an unknown command cancel a running
timer. An unknown command reads back as an empty string.

A one-shot timer still reads `"start"` inside its `fire` observer.
The field and event data are both `invalid`. The automatic `"stop"`
follows the callback. Restarting a positive countdown inside that
callback keeps it running.

In Edge 159, Hosanna and brs-engine 2.7.4 with brs-scenegraph 0.7.4
each matched **62 ordered events and 11 timing buckets** in
[the original control probe](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/timer-control-probe).
The Roku Ultra 4850X on OS 16.0.4 and the saved Streaming Stick+ trace
on OS 15.3.4 agreed. Buckets are 100 ms wide. Both previews and the
Ultra also alternated the two messages in the unchanged `TimerExample`
across four two-second intervals. The device evidence consists of five
stills, so it establishes message order only.

**Zero duration defers the callback.** Two starts during initialization
left the count at zero until initialization returned. A stop in the same
turn cancelled the pending fire. Restarting inside `fire` was less
predictable. These are final callback counts for HD probes on the
Ultra's 1080p display and in five runs per preview.

| Probe | Ultra | Hosanna | brs-engine |
| --- | --- | --- | --- |
| ZeroTimer, restart inside the first callback | One in three runs, two in one run | One in two runs, two in three runs | Two in all five |
| LaterTimer, additional starts and cancellations on later turns | Three in all three runs | Three in all five, all 28 rows matched | Four in all five, one extra early callback |

The [timer checks](./contribute-scenegraph.md#check-timer-callbacks)
exercise both JavaScript and BrightScript. Avoid relying on a fixed
number of zero-duration restarts inside a callback. The browser models
that race using millisecond deadlines. Roku's exact cutoff is unverified.

### Local time and calendar dates

Use `roDateTime.ToLocalTime()` once on a UTC value. It changes the stored
time, so a second call can shift it again. `GetTimeZoneOffset()` reports
the **current** offset in minutes to UTC. It can differ from the offset
at the stored date. For example, the Ultra reported zero in winter but
converted July 1 at 00:15 UTC to 01:15 and then 02:15 on a second call.

We compared the same offline ZIPs on a Roku Ultra 4850X running OS 16.0.4
and in Edge 159 with the Europe/London time zone. Both used HD scenes
on a 1080p display. Each count is a match for a full result line from
the device, excluding input echoes and start and end markers.

| Package | Hosanna at `0a7442d` | Hosanna at `aab80f0` | brs-engine 2.7.4 with brs-scenegraph 0.7.4 |
| --- | ---: | ---: | ---: |
| DateProbe | 2/12 | 12/12 | 11/12 |
| MonthBoundary | Stopped before the first result | 26/26 | 13/26 |

The pinned simulator reported 30 days in July, reset a spring clock
change to the Unix epoch and replaced the Task's fixed timestamp with
the current time. The final labels alone looked similar. The
[calendar checks](./contribute-scenegraph.md#check-local-time-and-calendar-dates)
compare the intermediate values as well. Other device time zones and
localized date formats remain unverified on hardware.

### Numeric types

On a Roku Ultra 4850X running OS 16.0.4 with an HD scene on an FHD
display, `Type(value, 3)` returned `Float` for a scalar float field and
`roFloat` for its observer payload and for a vector member. Both can hold
the same whole number. The preview keeps these types alongside JavaScript numbers. For an exact
signed 64-bit integer outside the safe range of a JavaScript number, it
uses a `bigint`. Converting that value to `Double` can lose precision.

### BrightScript expressions

The same BrightScript rules apply to standalone files, `roScreen` scripts
and SceneGraph components. For example, `2147483647% + 1` wraps to
`-2147483648`, while `2147483647& + 1` produces `2147483648`.
`5& / 2` yields a `LongInteger` of 2. A float divisor in `5& / 2.0`
yields a `Float` of 2.5. Use `try` and `catch` to check errors such as
division by zero and comparing a string to a number.

We compared two unchanged offline packages with a Roku Ultra 4850X
running OS 16.0.4. Both previews used Edge 159, an HD scene and the same
launch arguments. The Ultra used a 1920 × 1080 display. Counts show
matching expression records, including reported types and caught errors.

| Package | Hosanna at `2a050a8` | Hosanna at `835943b` | brs-engine 2.7.4 with brs-scenegraph 0.7.4 |
| --- | ---: | ---: | ---: |
| BoxedValues | 47/61 | 61/61 | 59/61 |
| FrameValues | 20/21 | 21/21 | 21/21 |

The reference simulator returned a result for mixed string and number
equality and division by zero. The Ultra caught both as errors. These
counts cover expression behavior only. Text rendering and untested
numeric conversions can still differ. See
[Check BrightScript expressions](./contribute-scenegraph.md#check-brightscript-expressions)
for the inputs, expected values and debugger checks.

### Encode and decode URI components

Call `EncodeURIComponent()` on each query key and value separately.
The method escapes spaces as `%20` and plus signs as `%2B`. Decoding
preserves a literal plus sign. Each call handles one layer of escaping.

```brightscript
place = "East Bay + 2/3"
print place.EncodeURIComponent()       ' East%20Bay%20%2B%202%2F3
print "%2B+".DecodeURIComponent()       ' ++
print "%252F".DecodeURIComponent()      ' %2F
print "ab%2".DecodeURIComponent()       ' empty string
print "a%00b".DecodeURIComponent()      ' a
```

The preview and the Ultra both return an empty string for a malformed
escape and continue running. A decoded zero byte ends the result.
`FindMemberFunction` finds both methods on `ifStringOps` for plain and
boxed strings. Call them on the string with no arguments.

We ran two unchanged offline HD packages in Edge 159 and on an Ultra
4850X running Roku OS 16.0.4 at 1080p. Each match requires the exact
value and type at the same position in the output. The reference used
brs-scenegraph 0.7.4.

| Probe | ZIP SHA-256 prefix | Hosanna `edacd38` | Hosanna `3417c51` | brs-engine 2.7.4 |
| --- | --- | ---: | ---: | ---: |
| UriPlain, valid inputs | `ab6c71323ab5` | 0/21 | 21/21 | 21/21 |
| UriFields, mixed inputs | `db33a9f16655` | 0/25 | 25/25 | 16/25 |

The earlier preview raised error 244 on each call. In `UriFields`,
brs-engine stopped at a lone `%`. A separate remote test showed all
six expected labels in Hosanna. The reference kept the third label
after a malformed escape. The unchanged Media starter now encodes
both sides of a configuration parameter at `source_5.brs` line 9198.

**Unicode limits.** In a separate 21-case decode, length and re-encode
check, Hosanna matched 19 results. The preview combined two independently
escaped surrogate halves into one character on re-encoding. It also
counted two UTF-16 units for U+10FFFF where the Ultra reported one.

### Associative array keys

Quote a key when its spelling matters to a later lookup. An ordinary
BrightScript associative array accepts either case for reads. A quoted
key keeps its spelling when enumerated. A bare identifier or dotted
assignment writes a lowercase name. A bracket assignment keeps the
spelling of the supplied string, including on a replacement.

```brightscript
spec = {"clippingRect": [1,2,3,4], "Label": 4, mixedKey: 7}
print spec.Keys().Join(" ")  ' clippingRect Label mixedkey
spec.SetModeCaseSensitive()
print spec["Label"]         ' 4
print spec["label"]         ' invalid
print spec.label            ' 4
```

Objects from `ParseJson` already use exact keys for bracket reads, including
objects inside arrays. Dotted reads and `LookupCI` ignore case. When both
`timerService` and `timerservice` exist, the most recently inserted spelling
won the dotted read in both insertion orders we tested. Changing the
value of an existing entry kept its place.

We replayed the same offline HD ZIPs in Edge 159 and on a Roku Ultra
4850X running OS 16.0.4 with a 1080p display. The table counts matching
output lines against the Ultra. It excludes launch markers and shows
`for each` order separately. The reference used brs-scenegraph 0.7.4.

| Check | Hosanna `4464304` | Hosanna `669e780` | brs-engine 2.7.4 |
| --- | ---: | ---: | ---: |
| RecordKeys, ordered `Keys()` and field operations | 7/11 | 11/11 | 7/11 |
| RecordKeys, exact position in two `for each` loops | 1/6 | 1/6 | 0/6 |
| CaseAccess, indexed and dotted reads, writes and calls | 7/7 | 7/7 | 5/7 |

The Ultra and Hosanna now find **two of three fields** after copying the
JSON into a case-sensitive record. Only the two quoted names match.
The reference finds three because it also preserves the bare `mixedKey`.

Three more packages tested changes to existing records. These counts
exclude launch markers and loop order. The one Hosanna mismatch in
`KeyCopy` was the spelling left after an `Append` collision.

| Check | Hosanna `669e780` | brs-engine 2.7.4 |
| --- | ---: | ---: |
| KeyEdits, writes, types and JSON | 27/27 | 20/27 |
| KeyModes, changing case mode and evaluation order | 22/22 | 19/22 |
| KeyCopy, SceneGraph fields, events and copies | 14/15 | 11/15 |

**Traversal remains different.** Both loops now visit the same names as
the Ultra in Hosanna, but in a different order. This can affect
`Append` when a case-sensitive source has several spellings of one key
and the destination ignores case. In 19 collision cases, each target
kept its own loop's last value and spelling. Hosanna matched the Ultra's
winner in 6 cases and brs-engine in 8. Use explicit key selection when
a specific spelling must win.

### Optional access

Each question mark guards one operation. With `gone = invalid`,
`gone?[bump()]` skips the index and `gone?.go?(bump())` skips the
argument. In `gone?.go(bump())`, the ordinary call evaluates the
argument and then fails with error 224. If `item` is an associative array
without a `go` method, `item.go(bump())` fails with error 244 before
evaluating the argument.

We compared four unchanged offline packages against a Roku Ultra 4850X
on OS 16.0.4 with an HD scene and a 1920 × 1080 display. The counts show
records matching the device in Edge 159. Each record includes the
observed side effects, value and type or caught error where applicable.

| Package | Hosanna at `a27c7c8` | Hosanna at `a31ea3b` | brs-engine 2.7.4 with brs-scenegraph 0.7.4 |
| --- | ---: | ---: | ---: |
| OptionalChain | 0/5 | 5/5 | 1/5 |
| ChainOrder | 12/30 | 30/30 | 21/30 |
| ChainLookup | 7/38 | 38/38 | 19/38 |
| ChainTyped | 7/42 | 42/42 | 23/42 |
| **Total** | **26/115** | **115/115** | **64/115** |

In a separate Left, Right, Left sequence in ChainLookup, the on-screen
call counter read 0, 1, 1 on Roku and Hosanna and 1, 11, 111 on
brs-engine. These results cover the exercised expressions and counters.
Other native methods, error details, timing and pixel fidelity remain
outside this comparison. See
[Check optional access](./contribute-scenegraph.md#check-optional-access)
for test inputs and debugger checks.

### Number formatting

The Roku Ultra 4850X on OS 16.0.4 returned `" 0.1428571"` for
`Str(1 / 7)`. The same value's `toStr()` returned `"0.142857"`.
In Edge 159, we compared both strings and the input type on every
row of two offline HD packages against the Ultra on a 1080p display.

| Package | Hosanna at `fc9cf55` | Hosanna at `b62ef06` | brs-engine 2.7.4 with brs-scenegraph 0.7.4 |
| --- | ---: | ---: | ---: |
| NumberText | 1/23 | 23/23 | 23/23 |
| RoundBoundary | 6/36 | 36/36 | 36/36 |

Only the `Str` column differed in the earlier Hosanna run. These are
[exact string checks](./contribute-scenegraph.md#check-number-formatting).
They do not measure glyph shapes or animation.

### Typed arrays

Fields declared in XML or with `addField()` copy the array on write and
read. A `nodearray` retains the original nodes. A `rect2darray` accepts
rectangles as four numbers or as objects with `x`, `y`, `width` and `height`.
Assigning `invalid` leaves one invalid slot in a node array, preserves a
rectangle array and clears `LayoutGroup.itemSpacings`. The unchanged
[invalid field probe](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/invalid-field-probe)
now reports one notification for that spacing reset. The sweep still
stops at `MaskGroup.maskSize`.

### Focus and panel movement

The HD previews ran the [nested focus](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/nested-forward-focus-probe)
and [detached focus](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/detached-focus-adoption-probe) packages
with the same inputs. Hosanna matched all 47 gallery events and 10 link
checks on OS 16.0, and all 141 adoption events on OS 16.1.4. A detached
list can gain a link to itself before it receives keys. After mounting and
receiving content, it can take focus behind a dialog. Dismissing the
dialog lets the list handle the next key.

- The [panel handoff check](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/panelset-bounce-focus-probe) covers
  five callbacks on a Streaming Stick+ running OS 16.0.4. All 194 Hosanna
  events matched after removing the run identifier and model name.
  The Roku traces for this and nested focus omit the recorded resolution.
- The [slide check](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/panelset-slide-probe) uses an HD Express 4K+
  trace from OS 16.0. Hosanna matched 221 ordered events and 22 layout
  checkpoints. The test also compares 16 completed sliding intervals.
  The first incoming panel can start farther offscreen on Roku. Frame
  counts and intermediate coordinates vary. With a three-panel stack
  and `slideDuration = 0`, both Roku and Hosanna retain the outgoing
  child and leave `slidingStatus` true. Use a positive duration to let
  the transition finish.
- Try **SlidingPanels**, **PanelSetExample** and **OverhangPanelSetSceneExample**
  with [offline responses](#provide-offline-responses). Check the first
  description, then press Down, Right, Down, Left and Up. The grid should
  receive the middle Down. Left should restore the second list row. In
  **ListPanelExample**, the Ultra and Hosanna kept the highlight's inner
  fill at x 109, y 161, width 512 and height 52 in HD coordinates through
  Down, Down and Up. Fonts, highlight artwork and grid scrolling still differ.

### Buttons and choice lists

Try the four [original Roku examples](#try-the-samples) in an HD scene.

- In `ButtonExample`, press OK twice. A standalone `Button` reports
  `buttonSelected` with `invalid` data each time.
- In `ButtonGroupExample`, press Down, OK, Up. Focus moves from OK to
  Cancel and back. The group reports index 1 before Cancel's own
  `buttonSelected` event. Up at the first button and Down at the last
  pass to the parent. The two buttons occupy 158 × 114 scene pixels.
- In `CheckListExample` and `RadioButtonListExample`, press Down, OK,
  Down, OK, Up. The labels scroll under the fixed highlight, wrapping
  past a divider. CheckList starts on a checked row with Animations
  also checked. The two presses add Z-Order/Parent-Child and clear
  Animations. The radio list moves its single check from Animations to
  Z-Order/Parent-Child and back. Up moves focus without changing selection.

On Roku Ultra 4850X, OS 16.0.4, and in Hosanna `e79f757003`, the list
highlight stayed at (426, 244), 380 × 52. In brs-engine 2.7.4 it stayed
at (428, 250), 376 × 44. All used a 1080p display and a 1280 × 720
scene. Both previews ran in Edge 159.0.4402.72. The table shows the
range of pixels differing from Roku by more than 24 in any RGB channel
within each control area. Each area lists x, y, width and height.

| Control | Stills | Area | Hosanna before (`6081685631`) | Hosanna | brs-engine |
| --- | ---: | --- | ---: | ---: | ---: |
| Button | 2 | 500, 320, 280, 80 | 68.21% | 12.51% | 22.41% |
| ButtonGroup | 4 | 550, 295, 180, 130 | 97.96–98.17% | 8.35–8.67% | 22.84–23.16% |
| CheckList | 6 | 420, 236, 400, 240 | 97.82–97.88% | 11.13–12.23% | 17.33–18.63% |
| RadioButtonList | 6 | 420, 236, 400, 240 | 97.87–97.94% | 10.39–11.36% | 16.18–17.34% |

**All four still miss the 2% visual limit in both previews.** Letter
weights, icon edges and highlight artwork differ. In the list videos,
the “Events and Observers” label moved up 48 px, up 48 px and back down 48 px on
all targets. Aligning the first visible Down once and sampling nearest
frames at quarters of each Roku move, the largest offsets were 30 px
for CheckList and 13 px for RadioButtonList in Hosanna. In brs-engine
the offsets were 27 px and 14 px respectively.
The limit is 6 px. The 15 fps HDMI and 25 fps browser recordings
sample motion differently. The Ultra recording of ButtonGroup also
shows 5.4 s between focus changes for keys sent 4.4 s apart.

The originals log no selection callbacks. Two separate offline probes
compared the complete ordered field notifications for each key, including
keys without a callback. Hosanna matched 53 of 53 and brs-engine matched 36 of 53.
For example, Down in the group also triggered `focusButton` in brs-engine.
Run `node test/brs-preview/run.mjs` to check initial selection,
repeated OK, OK during scrolling, replacement and empty content.
To replay the original ZIPs, follow the capture steps in
`test/brs-preview/conformance/gallery.md` and pass the four example names
to `capture_gallery`. Event order in those ZIPs remains unmeasured.

### ArrayGrid coordinates and navigation

An item's rectangle describes the space reserved for it. A 100 × 100
custom component in a 200 × 50 grid slot still reports a 200 × 50 slot.
Check `subBoundingRect("focusItem")` on the collection. Use
`ancestorSubBoundingRect("item1", group)` to include transforms up to
a particular parent, or `sceneSubBoundingRect("item1")` for scene coordinates.
These queries also work for slots outside the visible rows.

| Device observation | Scene | Roku OS | Hosanna | brs-engine |
| --- | --- | --- | ---: | ---: |
| [Grid rectangles](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/grid-rect-probe), each resolution | HD and FHD | 16.0.4 | 861/861 | 819/861 |
| Empty RowList rows | FHD | 16.0.4 | 25/25 | 25/25 |
| Remove a banner and move Down | FHD | 16.0.4 | 26/26 | 18/26 |
| Clear and refill a grid, cases A1–A6 | FHD | 16.0 | 38/38 | 38/38 |

These counts use [selected records](./contribute-scenegraph.md#compare-events-layout-and-pixels)
from the Express 4K+ traces. The banner trace omits the display resolution.
Both previews reached the expected destinations in all 29 short-row
checks. The HD fixed-wrap border measured 190 × 130 at (245,105) on Roku
and in Hosanna. Hosanna matched the three short-row event sequences.

On an Ultra 4850X running OS 16.0.4, we also checked the unchanged
`variableWidthRowList` sample at FHD. Press Right and Down. The counter
on row two reads **1 of 3** in Hosanna and on Roku. Right twice moves
across the two narrower items. In a separate offline PosterGrid check,
a 512 × 288 poster with one default caption line occupied a 512 × 332
slot at HD and 512 × 342 at FHD.

### Returning to a replaced page

A custom cell can show the right poster while its focus callback still
reads the old content. In [three 48-row tests](./contribute-scenegraph.md#check-a-replaced-page),
we replaced the first two rows while focus was far down the feed, then
returned to item 0. We did this ten times per control on a Roku Ultra
4850X running OS 16.0.4 and in both previews at 1920 × 1080.

| What matched Roku | Hosanna | brs-engine |
| --- | ---: | ---: |
| Same XML instance on return | 30/30 | 30/30 |
| New content bound to that instance before the jump back | 30/30 | 0/30 |
| Correct title, index and row at first focus on return | 30/30 | 10/30 |
| Ordered grid notifications and edit results | 93/93 | 72/93 |
| Ordered cell focus notifications | 93/93 | 49/93 |
| Expected poster, badge and selection marker on return | 360/360 | 360/360 |
| Checkpoints with all three regions matching in every cell | 108/108 | 89/108 |

Each control contributed 31 event groups, including startup. The 10
matching first-focus reads in brs-engine came from RowList. MarkupList
and MarkupGrid left the cell's `rowIndex` at −1 on Roku and in Hosanna.
The 108 checkpoints cover 1,296 visible cells, including the 360 on
return. In the 19 differing checkpoints, brs-engine placed the focused
MarkupGrid item in the first or second visible row. Roku and Hosanna
placed it in the fourth. The checks cover selected regions. Fonts and
border edges still differ.

**Live cells and memory.** In Edge 159 on macOS 27.3.1, we counted distinct
cell markers in V8 snapshots at startup and after trips 5 and 10. Heap
growth covers the page and its workers over the final five trips. The
frame column shows the 95th percentile between animation callbacks.

| Control | Preview | Live cells | Heap growth | Frame interval |
| --- | --- | ---: | ---: | ---: |
| MarkupGrid | Hosanna | 16 → 80 → 80 | +96 KiB | 16.8 ms |
| MarkupGrid | brs-engine | 16 → 80 → 80 | +164 KiB | 16.7 ms |
| MarkupList | Hosanna | 4 → 20 → 20 | +56 KiB | 16.7 ms |
| MarkupList | brs-engine | 4 → 21 → 21 | +228 KiB | 16.7 ms |
| RowList | Hosanna | 16 → 80 → 80 | +80 KiB | 16.8 ms |
| RowList | brs-engine | 20 → 115 → 115 | −26 KiB | 16.7 ms |

These figures describe one run at `65d721cea0`. They exclude GPU memory,
screenshot pauses and input latency. Hosanna budgets five windows of
custom cells and reuses hidden items under pressure. The device creates
more items ahead of time. An app should refresh every badge and image
on `itemContent` changes.

### LabelList text and focus

In [the default list](/roku-comparisons?sample=LabelListExample&view=video),
press **Down**, **Down**, **OK**, **Up**. Watch the text scroll under the
fixed highlight. The Ultra and Hosanna drew it at (426, 244) with a size
of 380 × 52 through all five checkpoints. The reference drew 376 × 44 at
(428, 250). The [floating list](/roku-comparisons?sample=LabelListFocusStyleExample&view=video)
and [enlarged text](/roku-comparisons?sample=LabelListFocusFontExample&view=video)
move the yellow title without drawing a bar.

**Moving titles, 2 January 2027.** In three HD runs of the unchanged
sample, the Ultra showed two gray titles crossing the bar. The outgoing
title also reappeared in white below the divider. At `ec75047` Hosanna
switched the whole title between black and white and left the bottom
empty until landing. At `ff127ee` both preview paths blend by distance
from the bar. All three [first Down comparisons](./contribute-scenegraph.md#measure-moving-titles)
showed both clipped titles and the returning text. brs-engine 2.7.4
showed dark returning text. The five settled highlights kept their
original positions in every run.

On a separate four-row probe, the Ultra reached row 2 about 1.2 s into
a held **Down** starting at row 1. Hosanna reached 2.00 and brs-engine
reached 1.64 at the nearest observed times. After release at 1.3 s,
the final focus notification for row 3 arrived at 1,397–1,398 ms on
Roku, 1,412–1,414 ms in Hosanna and 1,505–1,506 ms in brs-engine.
Hosanna previously took 1,530–1,531 ms. During a quick reversal, both
Hosanna paths and the Ultra reported the change to **Up**. The pinned
simulator omitted that direction change.

The Ultra HDMI stream sampled at 15 fps and repeated one intermediate
position. The callback traces provide the timing above. Across the 15
settled sample comparisons the focused baseline stayed within 1 px of
Roku in Hosanna and 4 px in brs-engine. The next title still had about
18% and 7% more ink respectively. Foreground differences of 6.76–7.77%
and 12.14–13.05% exceeded the strict 2% limit. This follow-up leaves
the dated 64-sample results intact.

On 2 January 2027, the JavaScript preview caught up with the
BrightScript preview for `LabelListExample` centering. At `2e7aced`,
JavaScript measured the 340 × 192 row area and placed focus at (450, 262).
At `f8153b117a` both paths measured 388 × 228 including the outsets and
wrap divider. All five settled frames matched one another in Edge 159
using the Roku samples revision `35f8dcb7`. The Ultra 4850X on OS 16.0.4
still differed on 7.34–8.36% of foreground pixels, down from 22.68–23.89%
in JavaScript. brs-engine 2.7.4 differed on 12.14–13.05%. Each result
exceeded the strict 2% limit.

Compare the [before video](https://github.com/user-attachments/assets/5233028c-9d83-486d-807f-f0fa40758e40)
and [after video](https://github.com/user-attachments/assets/fd3c042f-1307-4b5d-86f6-5c042f2e0f89).
The two Edge recordings play alongside stills from the Ultra. Pause after
the second Down press or inspect the [before](https://github.com/user-attachments/assets/b8a7d8e7-4e98-423d-bafc-95cff690c09d)
and [after](https://github.com/user-attachments/assets/771744be-f7c4-44f9-9b9a-5f91c5dfcd0e)
screenshots to see the 24 px horizontal and 18 px vertical correction.

A separate [bounds check](./contribute-scenegraph.md#measure-labellist-text)
compared local, parent and scene coordinates at HD and FHD. Each Hosanna
path matched 27 populated rectangles and three empty rectangles at each
resolution. brs-engine matched none of those 30 at either resolution.
Its top outset was 4 px at HD and 6 px at FHD. Roku used 6 px and 9 px.

At `d9ee665fca`, Hosanna matched the visible focus destination at all
15 checkpoints on a Roku Ultra 4850X running OS 16.0.4. In the original
HD scenes, the largest focused width error was 3 px in Hosanna and
8 px in brs-engine 2.7.4. No title was cut off. The [scorecard](./roku-sample-scorecard.md#labellist-rerun)
keeps the stricter pixel check separate.

Stroke weight still differs. For example, in the default list the next
regular title had 17% more measured ink than Roku in Hosanna and 7% more
in brs-engine. For the enlarged focused title the excess was 8% and 38%
respectively. The [baseline estimate](./contribute-scenegraph.md#measure-labellist-text)
differed by at most 1 px on focused rows in Hosanna and 10 px in brs-engine.

The original samples do not log selection callbacks. A separate HD and FHD
control observed focus, loss of focus and selection. Both BrightScript
previews matched the Ultra’s 25 notifications at each resolution, including
a second announcement of the focused item after the screen appeared.
The JavaScript control had no `roSGScreen.show()` step. Its other 24
notifications matched, and its list pixels matched Hosanna’s BrightScript
output in all 30 captures. The FHD enlarged title still sat about 2 px
below the Ultra’s baseline.

A [separate startup check](./contribute-scenegraph.md#measure-labellist-text)
at `d942e70671` matched the Ultra's list notifications after `show()`
returned. In three transfers on the Ultra, the old list reported its
item just before the new list did. Focus stayed on the new list.
With no transfer the first event arrived after startup. brs-engine
delivered the first item before `show()` returned in both cases.
The [scene startup checks](#scene-startup) also cover when
initialization runs relative to those callbacks.

#### Letter placement in list titles

A title can have the right width and still have uneven gaps. At
`64a1c6db70`, the shared renderer uses measured Roku advances to place
letters in simple system-font titles. The [replay](./contribute-scenegraph.md#measure-labellist-text)
covered each focused title and the next regular title at all five
checkpoints. The figures below are mean absolute horizontal distances
from the Ultra in HD pixels, estimated from the centers of 151 visible
characters per sample, counting repeated frames. They include any shift
of the whole title.

| Sample | Hosanna at `6bc59f4940` | Hosanna at `64a1c6db70` | brs-engine 2.7.4 |
| --- | ---: | ---: | ---: |
| Default | 1.55 | 0.97 | 2.20 |
| Enlarged | 1.48 | 0.80 | 27.17 |
| Floating | 1.37 | 0.65 | 26.43 |

All three averages fell, though individual letters still vary. No title
was clipped. Hosanna's estimated baselines stayed within 1 px of Roku.
Mean focused width error rose from 0.4 to 0.8 px for the default list
and from 1 to 2 px for enlarged text. It stayed at 1.8 px for floating
focus. The [strict pixel check](./roku-sample-scorecard.md#labellist-rerun)
still fails on every frame.

For a separate scrolling check in Edge 159, we alternated four paired
20-key runs on the default list at `6bc59f4940` and `251fc3a507`,
repeating Down, Down, Up, Up. Both
builds handled every key. Four live titles used eight extra elements
in total, with no growth. Mean browser task time per key rose from
7.97 to 9.53 ms. The median interval between animation callbacks stayed
at 16.7 ms. These timings describe one machine and exclude input-to-paint
latency.

### List and grid motion

The following [Edge replays](./contribute-scenegraph.md#check-a-moving-list-or-grid)
count ordered event groups, including any repeated callbacks within a step.
The early OK and focus-transfer checks count individual events. All scenes
are HD. The Ultra used a 1920 × 1080 display.

| Measurement | Roku OS | Hosanna | brs-engine |
| --- | --- | ---: | ---: |
| Grid movement, Express 4K+ | 16.0 | 75/75 | 64/75 |
| LabelList and MarkupList, Express 4K+ | 16.0 | 56/59 | 49/59 |
| Same list package, Ultra 4850X | 16.0.4 | 59/59 | 52/59 |
| Three RowList styles, Express 4K+ | 16.0 | 51/58 | 25/58 |
| OK during movement | 16.0 | 40/40 | 4/40 |
| Early OK followed by two settled selections | 16.0 | 22/22 | 2/22 |
| Focus taken and restored during animation | 16.0 | 53/53 | 53/53 |

The Express recorded two focus landings on three rapid doubles. The
Ultra recorded one on each double with presses sent about 150 ms apart.
Both previews matched the Ultra's 56 focus outcomes. Hosanna also
matched all 72 grid steps and 57 RowList steps. Seven RowList groups
differ in the timing or presence of individual item and row focus callbacks.
The RowList checks stop before ZoomRowList. These totals exclude exact
frame timing and glyph shapes.

#### Default RowList posters

A RowList without an item component stretches the whole image to the
cell. A portrait image in a square cell gets wider, and a circle becomes
an oval. To keep the original proportions, use a custom item with a
Poster and set its `loadDisplayMode` to `scaleToFit` or `scaleToZoom`.

Compare the AdvancedRowList HD control
[before](/roku-comparisons?sample=AdvancedRowList&head=a460b1c5c84571f700965fca2214521fbbe1ac03&view=video)
and [after](/roku-comparisons?sample=AdvancedRowList&head=3bb01c04db1c6590c9f033990366a9e384c9be17&view=video).
On the first row, look at the top of the yellow arc in tile 01. The same
local feed and artwork ran in Edge 159 and on an Ultra 4850X with Roku
OS 16.0.4. We reused the Ultra stills for control ZIP `0bacdaeea5`.
These counts cover seven checkpoints. A pixel differs if any RGB channel
differs from Roku by more than 24 levels.

| Preview | Poster area | Menu | Share of 3,729,600 foreground pixels |
| --- | ---: | ---: | ---: |
| Hosanna `a460b1c5` | 1,010,443 | 44,132 | 28.28% |
| Hosanna `3bb01c04` | 157,969 | 44,132 | 5.42% |
| brs-engine 2.7.4 | 309,517 | 46,472 | 9.54% |

Both previews matched all 12 logged messages through selection of item 1
in row 1. Both still exceeded the strict 2% limit in at least one region
at every checkpoint. The original ZIP `4113b77f94` ran in both previews
with offline responses. Its external feed prevents an offline device run,
so its [scorecard](./roku-sample-scorecard.md) result stays unmeasured.

A separate test marked all four edges of portrait, square and landscape
images. The Ultra, brs-engine and the new Hosanna build retained 168 of
168 marks across 42 fully visible cells. The previous Hosanna build kept
98. Both Hosanna builds clipped the next tile at the list edge like Roku
on all 14 rows. The reference let it extend beyond the edge. After OK
replaced the content, Roku focused item 3 in row 0. Both previews focused
item 0 in row 0. Hosanna also repeated the initial focus callback.

#### Moving focus outlines

Press Right to see the outline glide between tiles, then Down to see tiles
scroll under a fixed outline. In AdvancedRowList, press Right once to
enter the row before moving between tiles. These HD controls use the same local feeds
and images on all three targets. They do not change the original sample
scores. The Ultra 4850X ran Roku OS 16.0.4. Both previews ran in Edge 159.

| Replay | Ultra and Hosanna `5a52a4b13e` outline in pixels | brs-engine 2.7.4 outline |
| --- | --- | --- |
| [GridPanelExample](/roku-comparisons?sample=GridPanelExample&view=video) | 526 × 346 at y = 152 | 522 × 349 at y = 152 |
| [PosterGridExample](/roku-comparisons?sample=PosterGridExample&view=video) | 526 × 346 at y = 153 | 522 × 349 at y = 151 |
| [AdvancedRowList](/roku-comparisons?sample=AdvancedRowList&view=video) | 210 × 210 at y = 134 | 204 × 204 at y = 137 |

The Ultra and Hosanna drew a five-pixel stroke. The reference drew seven.
On a separate run with longer holds, AdvancedRowList matched the Ultra’s
16 ordered focus and selection messages in Hosanna. A 1.2-second Down
hold landed on row 4. The reference landed on row 3 and added a callback
on the following Right hold.

Reversing direction after 140 ms left a visible difference. On GridPanel
the left edge reached x = 562 on HDMI, 535 in Hosanna and 657 in the
reference. The Edge captures use compositor timestamps. HDMI supplied
one frame about every 67 ms and sometimes repeated a position. The
recordings show the path and landing. They cannot establish exact
input latency.

### ZoomRowList and TimeGrid

The [specialized grid checks](./contribute-scenegraph.md#check-a-zooming-row-or-program-guide)
use the same four original packages in Edge and on an Ultra 4850X running
Roku OS 16.0.4 at 1920 × 1080. The comparison preview runs brs-engine 2.7.4
with brs-scenegraph 0.7.4.

| FHD observation | Hosanna | brs-engine |
| --- | ---: | ---: |
| ZoomRowList default cases with all three row rectangles correct | 46/46 | 0/46 |
| Empty-row focus destinations | 5/5 | 5/5 |
| Row layouts with matching focus state | 44/44 | 44/44 |
| Ordered row focus callbacks in those layouts | 69/69 | 69/69 |
| Captures with matching focus outline | 9/9 | 9/9 |
| Captures with every visible tile in place | 9/9 | 4/9 |
| TimeGrid channel and program index pairs | 26/26 | 11/26 |
| TimeGrid ordered callback groups | 26/26 | 3/26 |
| TimeGrid selected channel and program | 6/6 | 3/6 |
| TimeGrid highlight rectangles | 26/26 | 0/26 |

ZoomRowList can land on an empty row at column zero. A jump to column
one first reports the remembered column. Hosanna emitted all seven
`rowItemFocused` callbacks. The comparison preview skipped the two
intermediate callbacks. A negative clip can reveal earlier rows on a
long list. In the five-row case the Ultra kept them hidden.

TimeGrid measures its channel slots from `itemSize`. A program can remain
focused when Right reveals its trailing half-hour. With `fillProgramGaps`
enabled, selecting an empty part of the guide returned program index
`-1` on channel 2.

The rectangle checks use exact reported row bounds and a two-pixel
tolerance on captured highlight and tile edges. The 44 layout states
stop before content replacement. These counts exclude the clock, glyph
shapes, exact animation timing, internal row ancestry and edits from
inside an observer. Check those separately on a device.

### Packaged posters

The original [zoomRowListDefaultLayoutTest](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components/lists%20and%20grids/zoomRowListDefaultLayoutTest)
requests `images/16x9`. Its ZIP stores `images/16X9`. We ran the unchanged FHD
sample on an Ultra 4850X with Roku OS 16.0.4 and in both simulators in
Edge 159. Hosanna gave the same results for the ZIP and its extracted
files at the [seven checkpoints](./contribute-scenegraph.md#check-packaged-posters).

| Comparison with Roku | Hosanna `6081685631` | Hosanna `8f09a0dd9b` | brs-engine 2.7.4 |
| --- | ---: | ---: | ---: |
| Correct image in a visible slot | 0/90 | 90/90 | 90/90 |
| Image regions within the pixel tolerance | 0/90 | 50/90 | 0/90 |
| Matching settled row and item | 7/7 | 7/7 | 7/7 |

One more slot requested `15.jpeg`, which the ZIP lacks. Roku and both
previews left it empty. Both previews still differ from Roku in text
rendering. OK left focus on row 0, item 1. The sample does not report
the selected index on Roku.

In three HD probes, Hosanna matched all 66 device log records for
`Poster`, `roBitmap`, `ReadAsciiFile` and `roFileSystem`. With both
`HEADER.xml` and `Header.xml` packaged, Roku and Hosanna listed both names
and read each exact match. A request for `header.XML` read `HEADER.xml`
regardless of ZIP order. The preview uses the first spelling in ASCII
order as a fallback. The comparison engine returned the last entry
for both exact names.

### ZoomRowList horizontal motion

On the [original FHD sample](/roku-comparisons?sample=zoomRowListDefaultLayoutTest&view=video),
the row now slides under the stationary outline. In the earlier build the
first frame already showed the destination, with the next poster missing
until the following frame. The new preview keeps one more poster ready
on the focused row. On the first frame of Left that poster reached
x = 223 in Hosanna, 233 on Roku and 241 in brs-engine. The left
edge of the outline stayed at x = 181 in both previews and 183 in
the HDMI capture, measured in FHD pixels.

The first Right press moved the artwork about 604 pixels. These are
displacements in FHD pixels at the nearest captured frame to each
quarter of a 333 ms step. Roku sampled those three points at 67, 133
and 267 ms. Edge sampled at 80, 160 and 240 ms. The final column
shows the settled position at 400 ms.

| Target | First change | ¼ | ½ | ¾ | Settled |
| --- | ---: | ---: | ---: | ---: | ---: |
| Roku Ultra | 48 | 289 | 501 | 587 | 604 |
| Hosanna `5a46f15d5c` | 603 | 603 | 603 | 603 | 603 |
| Hosanna `0d50ebdb05` | 61 | 385 | 544 | 598 | 603 |
| brs-engine 2.7.4 | 82 | 387 | 545 | 596 | 604 |

Across Right, Right and Left, the first and last visible changes were
333–400 ms apart on Roku, 280–320 ms in Hosanna and 280–320 ms in brs-engine.
The Ultra HDMI recording sampled every 67 ms and repeated some frames.
Edge sampled every 40 ms. The first counter update followed the first
movement by 400 ms on Roku and 320 ms in Hosanna. In brs-engine the
counter changed with the first movement. These recordings cannot
resolve the timing of individual 60 Hz frames.

Two separate [input probes](./contribute-scenegraph.md#check-zoomrowlist-motion)
compared ordered scrolling, focus and selection callbacks by key.
Hosanna matched 24/24 key groups on each, including the item focus flag.
With that flag included, brs-engine matched 17/24 and 11/24. The first
two steps took 334 and 342 ms on Roku and 342 and 349 ms in Hosanna
between scrolling callbacks. Early OK selected the destination before
focus settled. A 1.2 s
hold starting on item 2 landed on item 6 in Roku and Hosanna and item 5
in brs-engine. The preview still approximates repeat acceleration.
Edits from callbacks and internal row ancestry remain partial.

A separate Edge run measured the cost of drawing intermediate frames.
All 24 keys on each build produced visible changes. The slowest response
was on Left. Both builds had a maximum frame interval of 16.8 ms.

| Hosanna build | Median to first change | p95 | Slowest | Median changed frames per key | Mean browser task time per frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| `397f1967b0` | 19.8 ms | 24.1 ms | 24.1 ms | 2 | 0.32 ms |
| `0d50ebdb05` | 29.1 ms | 46.4 ms | 47.3 ms | 17 | 0.45 ms |

These timings describe one local run on the unchanged ZIP. Task time
includes idle frames during the test.

### Offline ChannelStore

`ChannelStore` runs strictly offline in both direct JavaScript and compiled
BrightScript previews using synthetic local fixtures (`pkg:/csfake/*.xml`,
`pkg:/csfake/fixtures.json`, or `setOfflineFixtures`). Every offline response
labels itself with `simulated = true` and descriptive status text; no real
accounts, credentials, live transactions, external requests or hardware store
commands are ever issued.

A read-only metadata probe on a leased Ultra 4850X (Roku OS 16.0.4, 1920 × 1080,
without issuing any store command) verified construction, `subtype() = "ChannelStore"`,
`parentSubtype("ChannelStore") = "SceneGraph::Node"`, `isSubtype("Node") = false`,
`focusable = false`, and all 34 fields (4 inherited `Node` fields plus 30
`ChannelStore` fields, including `storeChannelCredDataStatus` typed as `ContentNode`
and `deltaOrder`, `request`, and `requestStatus` defaulting to `invalid`).

Regression suites verify matching JS (`WebSGChannelStore.test.ts`) and Edge
BrightScript (`test/brs-preview/channel-store.mjs`) behavior for catalog,
cancellation (`status = 2`), unavailable (`fakeServer = false` and fixture
outages), error (`-3` empty/invalid/mismatched orders, malformed XML, `-4`
invalid generic requests), incremental `deltaOrder` updates, exact-case
`GetRokuCustomerId`, event order (synchronous input write, asynchronous response),
chained retries, and teardown timer cancellation on `unmount()` / screen close.

### Outside this replay

Of the 132 probe directories, 85 have both device and engine traces,
four have only device traces, eight have only engine traces and 35 have
neither. A pair may cover different inputs. The checks above cover only
the listed cases. They exclude glyph shapes, wrapping and pages 2 and 3
of the text test.

Check movement separately. In the
[recorded RowList experiment](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/rowlist-motion-rect-probe),
Roku OS 16.0.4 and the saved engine trace agreed on all 11 final layouts.
Six moves began with different rectangles. In the Roku screenshot the banner
appeared 36 design units above its reported position. This comparison uses
upstream recordings only. See [how to compare events, layout and pixels](./contribute-scenegraph.md#compare-events-layout-and-pixels).

## Node inventory

The table follows [Roku's SceneGraph class tree](https://developer.roku.com/dev/docs/scenegraph)
checked on January 1, 2027. It covers all 91 listed classes and eight extra
entries from BrighterScript 0.73.10's November 13, 2026 node catalog.
The keyboard definition file is a resource. Use browser Find to locate a class.

- **Tested** means the named behavior was observed in an Edge example or contract.
- **Partial** means the binding has a significant known restriction, even when the example works.
- **Missing** means the preview lacks a dedicated binding. Some types
  still construct with [base behavior](./scenegraph-scenarios.md#constructor-results)
  and a warning.
- **Base** describes inherited behavior. These rows do not imply standalone construction.

Most inventory checks used HD. Validate device timing, fonts,
memory, media playback and services on Roku. No row promises complete API coverage.

| Node | Status | Behavior or next gap |
| --- | --- | --- |
| AnimatedImage | Partial | [Visual fields](#animated-images-effects-and-palettes). Packaged WebP, frame state, size and pause. Channel Lottie playback stays unavailable. |
| Animation | Partial | Linear and `inOutExpo` easing, start, stop, pause, resume and top-level repeat. |
| AnimationBase | Base | Basic playback via concrete animations. |
| ArrayGrid | Base | Slot rectangles, focus and selection through concrete collections. |
| Audio | Partial | [Packaged playback, pause, replay, completion and recovery](#muted-audio-and-soundeffect). Seek timing varies. |
| BifDisplay | Missing | No ZIP binding. Additional catalog entry. |
| BusySpinner | Tested | Poster rotation and visibility after image load. |
| Button | Tested | [Single and repeated OK](#buttons-and-choice-lists) report invalid buttonSelected data. |
| ButtonGroup | Tested | Managed buttons, focus links, end stops and group and child [selection order](#buttons-and-choice-lists). |
| ChannelStore | Partial | [Offline simulation](#offline-channelstore). Synthetic catalog, cancellation, unavailable, error, retry, deltaOrder, partner-order, credential and `GetRokuCustomerId` responses across JS and ZIP preview; 34 Ultra OS 16.0.4 fields. No live store transactions. |
| CheckList | Tested | [Fixed focus and wrap](#buttons-and-choice-lists), initial checks and toggles before itemSelected. |
| ColorFieldInterpolator | Tested | [Packed colors and painted fills](#color-interpolation) across multiple keys, alpha changes and reversal. Some channels differ by one level. |
| ComponentLibrary | Partial | [Local ZIPs](#load-a-component-library), provider names, load events and replacement. No live downloads. |
| ContentNode | Tested | Children, titles and field updates. |
| Dialog | Partial | [Information icon, divider, Options and reopening](#legacy-dialogs). |
| DialogBase | Base | [Dialog ancestry](#standard-dialogs). Direct construction and an XML subclass returned invalid on OS 16.0.4. |
| DynamicCustomKeyboard | Partial | [Packaged key layouts](#dynamic-keyboards-and-local-text-entry) and selection overrides. No suggestion popups. |
| DynamicKeyboard | Partial | [Shift, Caps Lock, pages, wrapping and editing](#dynamic-keyboards-and-local-text-entry). Key artwork differs. |
| DynamicKeyboardBase | Base | Shared keyboard fields and focus delegation through the four concrete controls. |
| DynamicKeyGrid | Partial | HD and FHD key definitions, selection, disabling and navigation. No custom bitmap icons. |
| DynamicMiniKeyboard | Partial | Six-column layout, character limit, edge bubbling and focus return. No voice service. |
| DynamicPinPad | Partial | Masked slots, navigation and deletion. Always masks secure selections. |
| Effect | Tested | [Visual fields](#animated-images-effects-and-palettes). Rectangle and Poster corners, borders, padding and gradients. |
| FloatArrayFieldInterpolator | Tested | [Visual fields](#animated-images-effects-and-palettes). Direct and clock-driven border radii, reverse and intermediate keys. |
| FloatFieldInterpolator | Tested | Poster opacity in PosterAnimation. |
| Font | Tested | [Named faces, XML roles, size changes, packaged TTF and OTF, missing files](#text-size-and-wrapping). |
| GridPanel | Partial | Grid keys stay in the panel until the grid yields. Header layout is approximate. |
| Group | Tested | Nested transforms, [inherited opacity](./roku-rectangle-capture.md#inherited-opacity) and custom XML children. |
| InfoPane | Partial | InfoLabel alias, infoText, bulletText, colors and bottom-aligned infoText2. Custom decoration remains open. Additional catalog entry. |
| Keyboard | Partial | Stock layout, Shift, cursor controls and wrapping. No device preferences. |
| KeyboardDialog | Partial | [Full keyboard, typing and Back](#legacy-dialogs). Label differences remain. |
| Label | Tested | System and packaged fonts, wrapping, alignment, opacity and grapheme-safe truncation. |
| LabelBase | Base | Basic text via Label. |
| LabelList | Tested | [Regular and focused text, inactive highlights and list bounds](#labellist-text-and-focus), floating focus, fixed wrap, held keys, reversal and selection. |
| LayoutGroup | Partial | Initial placement and float array spacing. No general live reflow. |
| ListPanel | Partial | Initial detail requests, fixed list focus and return from a grid. Highlight artwork differs. |
| MarkupGrid | Partial | Custom items, row and column sizes, jumps, animated keys, early OK and [recycling after page edits](#returning-to-a-replaced-page). |
| MarkupList | Partial | Custom items, row sizes, animated focus, held keys, jumps and [recycling after page edits](#returning-to-a-replaced-page). |
| MaskGroup | Partial | Package alpha masks, scaled edges and [animated offsets](#maskgroup-motion). External mask images remain open. |
| MiniKeyboard | Partial | Six columns and three bottom actions. No device preferences. |
| MonospaceLabel | Tested | characterWidth, byte-counted cells and fixed dots. Multibyte sequences take blank cells. Additional catalog entry. |
| MultiStyleLabel | Partial | Mixed-size lines, hard breaks, named styles and packaged fonts. Complex markup and tight trailing spaces still differ. |
| Node | Base | Field observers, child moves, cloning, focus links and [launch beacons](#check-launch-dialog-and-guide-beacons). See [numeric limits](#numeric-types). |
| Overhang | Partial | Title, options and clock. Uses text for branding. |
| OverhangPanelSetScene | Partial | Header updates, initial detail and focus return. Browser clock styling differs. |
| Panel | Partial | HD sizes, left position, full-screen takeover and child focus. |
| PanelSet | Partial | Two slots, stacked panels, mid-slide reversals, replacement and removal. See the zero-duration behavior above. |
| ParallelAnimation | Tested | Ordered and simultaneous child timelines. |
| ParentalControlPinPad | Partial | Local masked count and navigation. No parental PIN check. Private focus path differs. |
| PinDialog | Partial | [Four masked slots, highlight toggle and dismissal](#legacy-dialogs). |
| PinPad | Partial | Three-column navigation, masked slots, deletion and clear. |
| Poster | Partial | Local and offline images, load status, [package path lookup](#packaged-posters) and [scale and rotation pivots](#poster-pivots). No live downloads. |
| PosterGrid | Partial | Poster and first caption heights, row spacing, jumps and animated arrow navigation. Custom caption metrics remain open. |
| ProgressBar | Partial | [Local video](#local-video-and-transport-controls). Percentage, filled width and distinct buffering and retrieving controls. |
| ProgressDialog | Partial | [Clockwise spinner and timed dismissal](#legacy-dialogs). Artwork can appear late. |
| RadioButtonList | Tested | [Fixed focus and wrap](#buttons-and-choice-lists), single checked item and repeated OK. |
| Rectangle | Tested | Color, bounds, rotation, clipping and [overlap blending](./roku-rectangle-capture.md#inherited-opacity). [HD edges](./roku-rectangle-capture.md#hd-rectangle-edges) follow the display grid. [Touching opaque fills](./roku-rectangle-capture.md#touching-opaque-rectangles) match all 16 measured joins. Mixed colors and alpha can still differ. |
| RowList | Partial | Custom cells, posters, labels, counters, variable widths, per-row offsets and navigation across uneven rows. [Equal-size page edits](#returning-to-a-replaced-page) reuse cells. Some focus callbacks differ during holds. |
| RSGPalette | Partial | [Visual fields](#animated-images-effects-and-palettes). Color-map replacement and local-to-scene message dialog fills. Other controls vary. |
| Scene | Tested | Screen creation, [background image and fill](#scene-backgrounds), initial focus and Back. |
| ScrollableText | Tested | Line and page movement, focus, scroll thumb and boundaries. |
| ScrollingLabel | Tested | Maximum width, overflow delay, speed and repeat controls. |
| SequentialAnimation | Tested | Ordered and simultaneous child timelines. |
| SimpleLabel | Tested | fontUri, fontSize, horizontal and vertical origins and local bounds. |
| SoundEffect | Partial | [Muted WAV playback, overlap, failure and cleanup](#muted-audio-and-soundeffect). Audible output unverified. |
| StandardDialog | Partial | [XML areas, initial focus, dismissal and caller input](#standard-dialogs). |
| StandardKeyboardDialog | Partial | [Prompt, typed text, buttons and Back](#standard-dialogs). |
| StandardMessageDialog | Partial | [Messages, bullets, extended actions and repeated OK](#standard-dialogs). |
| StandardPinPadDialog | Partial | [Masked slots, navigation, highlight and Back](#standard-dialogs). |
| StandardProgressDialog | Partial | [Busy indicator, message and timed close](#standard-dialogs). |
| StdDlgActionCardItem | Partial | [Checkbox selection, radio focus and repeated selection](#standard-dialogs). |
| StdDlgAreaBase | Base | Parent type for dialog areas. |
| StdDlgBulletTextItem | Partial | Numbered bullets and wrapped rows. |
| StdDlgButton | Partial | Text, disabled state and focus highlight. |
| StdDlgButtonArea | Partial | Vertical actions skip a disabled middle button. |
| StdDlgContentArea | Partial | Measured child rows and scrollable text. |
| StdDlgCustomItem | Partial | App rectangle and assigned content width. |
| StdDlgDeterminateProgressItem | Partial | Progress ring and percentage update. |
| StdDlgGraphicItem | Partial | [Poster child and sized artwork](#standard-dialogs) at left, center and right. Intrinsic image sizing needs more comparison. |
| StdDlgItemBase | Base | Parent type for dialog items. |
| StdDlgItemGroup | Partial | [Three radio cards](#standard-dialogs), focus, selection and notification order. Mixed item groups remain unverified. |
| StdDlgKeyboardItem | Partial | Embedded keyboard, focus transfer and text event. |
| StdDlgMultiStyleTextItem | Partial | Inline color and bold style runs. |
| StdDlgProgressItem | Partial | Busy ring and adjacent message. |
| StdDlgSideCardArea | Partial | Right-aligned card, padding and divider. |
| StdDlgTextItem | Partial | Wrapping, secondary text and focusable scrolling. |
| StdDlgTitleArea | Partial | Primary title and divider. Icons remain open. |
| TargetGroup | Partial | Interpolated movement, wrap navigation and [selection during motion](#selection-while-a-target-is-moving) with XML target sets. |
| TargetList | Partial | Direction holds, focus changes and [live item selection](#selection-while-a-target-is-moving). More complex layouts need checks. |
| TargetSet | Tested | Shared rectangle arrays, focus index and live layout updates. |
| Task | Partial | Cooperative waits, render callbacks, port delivery and restart. No independent worker thread. |
| TextEditBox | Partial | Passive hint, text, cursor and secure display. No voice input. |
| TimeGrid | Partial | Fixed-focus channel wrap, program movement, gaps, time scrolling and selection. Custom channel renderers, alternate focus styles and live schedule updates remain unverified. |
| Timer | Tested | [Control writes, repeat, callback order, restart and deferred fire](#timer-control-and-callbacks). Zero-duration restarts can vary. |
| TrickPlayBar | Partial | [Local video](#local-video-and-transport-controls). Focus, elapsed and remaining labels, ticker and hash-mark edits. Thumbnails unverified. |
| Vector2DFieldInterpolator | Tested | Position in AnimationV2DExample and eased offsets in MaskGroup. |
| Video | Partial | [Local video](#local-video-and-transport-controls). Silent packaged H.264 playback, focus, pause, seek, end, missing file, retry and stop. |
| VoiceTextEditBox | Partial | Local hint, cursor, text and masked display. No dictation or private artwork children. |
| ZoomRowList | Partial | Row zoom, [packaged posters](#packaged-posters), custom items, decorations, empty rows, clipping and remembered columns. [Horizontal slides and holds](#zoomrowlist-horizontal-motion) include early OK, reversals and the wrap seam. Repeat acceleration and edits in observer callbacks remain partial. |

## How to check a change

Run an unchanged sample and look for an observable result. With the same
offline images in both emulators, move right twice and down in `SimpleRowList`.
The focus observer should report row 1, column 2. In `MarkupGridExample`,
check that only the focused poster brightens. In `SimpleTask`, watch the
iteration count advance and close the screen during a sleep.

Remaining gaps include held-key repeats, `InfoPane`,
easing curves beyond `linear` and `inOutExpo`, and more complete Task and transfer APIs.
The compiler accepts a subset of BrightScript. BrighterScript namespaces
require a project build through `bsconfig.json`. Unrestricted Roku
services remain outside this preview.

Keep the table current by changing the affected row alongside its test.
The [contributor guide](./contribute-scenegraph.md) explains ownership,
verification and evidence.
