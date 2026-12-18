import { afterEach, describe, expect, it, vi } from 'vitest';
import { RokuMainLoopRunner } from './RokuMainLoopRunner';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const runnerSource = readFileSync(resolve(__dirname, 'RokuMainLoopRunner.ts'), 'utf8');
const utilSource = readFileSync(resolve(__dirname, 'RokuMainLoopUtil.ts'), 'utf8');
const mainSource = readFileSync(resolve(__dirname, 'main.brs'), 'utf8');
const mainThreadScene = readFileSync(resolve(__dirname, '../../hosanna-ui/app-roku/HosannaMainThreadScene.xml'), 'utf8');
const combinedSource = `${runnerSource}\n${utilSource}\n${mainSource}`;

describe('Roku execution mode selection', () => {
  afterEach(() => vi.unstubAllGlobals());

  class ModeProbe extends RokuMainLoopRunner {
    selected = '';
    protected runMainThreadLoop(): void { this.selected = 'mainThread'; }
    protected runEventDrivenLoop(): void { this.selected = 'event'; }
    protected runTimerDrivenLoop(): void { this.selected = 'timer'; }
  }

  it.each([
    [true, false, 'mainThread'],
    [true, true, 'mainThread'],
    [false, true, 'event'],
    [false, false, 'timer'],
  ])('selects the requested execution mode (%s, %s)', (mainThread, event, expected) => {
    vi.stubGlobal('__ROKU_RENDER_LOOP_MAIN_THREAD__', mainThread);
    vi.stubGlobal('__ROKU_RENDER_LOOP_EVENT__', event);
    const runner = new ModeProbe({});
    runner.start();
    expect(runner.selected).toBe(expected);
  });
});

describe('Roku main loop runner source contract', () => {
  it('accepts the Scene clock handoff during launch and ignores queued main timer events after it', () => {
    const observe = runnerSource.indexOf('scene.observeField("mainCommand", port)');
    const launch = runnerSource.indexOf('scene.callFunc("hosanna_app_init", launchArgs)');
    expect(observe).toBeGreaterThan(-1);
    expect(launch).toBeGreaterThan(observe);
    const stop = runnerSource.slice(runnerSource.indexOf('private parkMainTimer'), runnerSource.indexOf('protected processMainCommand'));
    const lines = [
      'context.renderFrameTimer.control = "stop"',
      'context.renderFrameTimer.unobserveField("fire")',
      'context.renderFrameTimer = invalid',
      'context.scene.hsMainClock = false',
    ];
    let previous = -1;
    for (const line of lines) {
      const pos = stop.indexOf(line);
      expect(pos).toBeGreaterThan(previous);
      previous = pos;
    }
    expect(runnerSource).toMatch(/if context.renderFrameTimer <> invalid\s+if context.sceneClockTimer <> invalid\s+context.scene.hsMainClock = true\s+else\s+context.scene.callFunc\("hs_app_tick"\)/);
  });

  it('only resumes a Main timer parked by the opt-in handoff', () => {
    const handoff = runnerSource.indexOf('else if command.command = "UseSceneClock"');
    const resume = runnerSource.indexOf('else if command.command = "SetSceneClockActive"');
    expect(resume).toBeGreaterThan(handoff);
    const startup = runnerSource.slice(handoff, resume);
    expect(startup).toContain('context.sceneClockTimer = context.renderFrameTimer');
    expect(startup).toContain('m.parkMainTimer(context)');
    expect(startup).toContain('context.scene.hsMainClock = false');
    const active = runnerSource.slice(resume);
    expect(active).toContain('context.sceneClockTimer <> invalid');
    expect(active).toContain('context.renderFrameTimer = context.sceneClockTimer');
    expect(active).toContain('context.renderFrameTimer.observeField("fire", context.port)');
    expect(active).toContain('m.parkMainTimer(context)');
  });

  it('keeps the Main-thread Scene as a native key relay', () => {
    expect(mainThreadScene).toContain('extends="Scene"');
    expect(mainThreadScene.match(/<script\b/g)).toHaveLength(1);
    expect(mainThreadScene).not.toMatch(/<script[^>]*\buri=/);
    expect(mainThreadScene).toContain('function onKeyEvent(key as string, pressed as boolean)');
    expect(mainThreadScene).toContain('m.top.keyPressInfo = {key: key, press: pressed}');
  });

  it('ticks the app directly after dispatching Main-port messages', () => {
    const mainLoop = runnerSource.slice(
      runnerSource.indexOf('protected runMainThreadLoop'),
      runnerSource.indexOf('protected runEventDrivenLoop'),
    );
    expect(mainLoop).toContain('msg = wait(1, context.port)');
    expect(mainLoop).toContain('m.processMainLoopMessage(msg, context, type(msg))');
    expect(mainLoop).toContain('hs_app_tick()');
    expect(mainLoop).not.toContain('scene.callFunc');
  });

  it('keeps the no-module util limited to the public entrypoint', () => {
    const functionNames = [...utilSource.matchAll(/\bfunction\s+([A-Za-z0-9_]+)/g)].map(match => match[1]);

    expect(utilSource.trimStart().startsWith('// hs:no-module')).toBe(true);
    expect(functionNames).toEqual(['hs_runMainLoop']);
    expect(utilSource).toContain("import { RokuMainLoopRunner } from './RokuMainLoopRunner'");
    expect(utilSource).toMatch(/function hs_runMainLoop\(launchArgs: object\)[\s\S]*new RokuMainLoopRunner\(launchArgs\)[\s\S]*runner\.start\(\)/);
    expect(mainSource).toContain('hs_runMainLoop(launchArgs)');
  });

  it('exposes a subclassable runner with the main loop implementation in class methods', () => {
    expect(runnerSource).toContain('export interface RokuMainLoopContext');
    expect(runnerSource).toContain('export class RokuMainLoopRunner');
    expect(runnerSource).toContain('protected configureLoop(context: RokuMainLoopContext): void');
    expect(runnerSource).toContain('protected onUnknownEvent(msg: object, context: RokuMainLoopContext, msgType: string): boolean');
    expect(runnerSource).toContain('protected createMainLoopContext(launchArgs: object)');
    expect(runnerSource).toContain('protected processMainLoopMessage(msg: object, context: RokuMainLoopContext, msgType: string): boolean');
    expect(runnerSource).toContain('protected processMainCommand(command: object): boolean');
    expect(runnerSource).toContain('protected handleInputEvent(msg: object, scene: object): void');
    expect(runnerSource).toContain('protected handleTextToSpeechEvent(msg: object, scene: object): void');
    expect(runnerSource).toContain('protected handleDeviceInfoEvent(msg: object, scene: object): void');
    expect(runnerSource).toContain('protected handleAppMemoryNotificationEvent(msg: object, scene: object): void');
    expect(runnerSource).toContain('protected reportChannelMemoryStats(): void');
    expect(runnerSource).toContain('protected subscribeToLowMemoryEvent(deviceInfo: object, port: object): object | undefined');
    expect(runnerSource).toMatch(/if \(__ROKU_RENDER_LOOP_EVENT__\)[\s\S]*this\.runEventDrivenLoop\(\)[\s\S]*this\.runTimerDrivenLoop\(\)/);
  });

  it('dispatches hook and loop work through the runner instance', () => {
    expect(runnerSource).toContain('m.configureLoop(context)');
    expect(runnerSource).toContain('m.processMainLoopMessage(msg, context, msgType)');
    expect(runnerSource).toContain('m.processMainCommand(msg.getData())');
    expect(runnerSource).toContain('m.handleInputEvent(msg, context.scene)');
    expect(runnerSource).toContain('m.handleTextToSpeechEvent(msg, context.scene)');
    expect(runnerSource).toContain('m.handleDeviceInfoEvent(msg, context.scene)');
    expect(runnerSource).toContain('m.handleAppMemoryNotificationEvent(msg, context.scene)');
    expect(runnerSource).toContain('m.onUnknownEvent(msg, context, msgType)');
    expect(runnerSource).not.toContain('context.runner');
    expect(runnerSource).not.toMatch(/\bhs_[a-z_]*main_loop[a-z_]*\b/);
  });

  it('refreshes speech event registration before forwarding a Roku Audio Guide enable event', () => {
    const deviceInfoHandler = runnerSource.slice(
      runnerSource.indexOf('protected handleDeviceInfoEvent'),
      runnerSource.indexOf('protected handleAppMemoryNotificationEvent'),
    );

    expect(runnerSource).toContain('return m.mainLoopContext');
    expect(deviceInfoHandler).toMatch(
      /context = m\.mainLoopContext[\s\S]*if context <> invalid and info\.audioGuideEnabled = true[\s\S]*m\.rebindTextToSpeechEvents\(context\)[\s\S]*end if[\s\S]*m\.dispatchSystemEvent\(scene, event\)/,
    );
  });

  it('rebinds speech completion events before synchronizing Audio Guide after resume', () => {
    expect(runnerSource).toMatch(/else if command\.command = "RefreshAudioGuide"\s+m\.refreshAudioGuide\(\)/);
    expect(runnerSource).toMatch(/enabled = context\.deviceInfo\.IsAudioGuideEnabled\(\)\s+if enabled\s+m\.rebindTextToSpeechEvents\(context\)\s+end if[\s\S]*m\.dispatchSystemEvent\(context\.scene, \{\s+type: "roDeviceInfoEvent",\s+data: \{ audioGuideEnabled: enabled \}/);
    expect(runnerSource).toMatch(/context\.textToSpeech = CreateObject\("roTextToSpeech"\)\s+context\.textToSpeech\.SetMessagePort\(context\.port\)/);
  });

  it('retains and handles modern Roku app-memory notifications through the shared device flow', () => {
    const subscription = runnerSource.slice(
      runnerSource.indexOf('protected subscribeToLowMemoryEvent'),
      runnerSource.lastIndexOf('\n}'),
    );

    expect(runnerSource).toContain('memoryMonitor = m.subscribeToLowMemoryEvent(deviceInfo, port)');
    expect(runnerSource).toContain('memoryMonitor: memoryMonitor');
    expect(runnerSource).toContain('msgType = "roAppMemoryNotificationEvent" or msgType = "roAppMemoryMonitorEvent"');
    expect(subscription.indexOf('memoryMonitor.setMessagePort(port)'))
      .toBeLessThan(subscription.indexOf('memoryMonitor.EnableMemoryWarningEvent(true)'));
    expect(subscription).toContain('return memoryMonitor');
    expect(runnerSource).toContain('if usagePercent >= 95');
    expect(runnerSource).toContain('memoryLevel = "Critical"');
    expect(runnerSource).toContain('else if usagePercent >= 80');
    expect(runnerSource).toContain('memoryLevel = "Low"');
    expect(runnerSource).toContain('memoryLevel = "Normal"');
    expect(runnerSource).toContain('memoryPressureSource: "roku-app-memory"');
    expect(runnerSource).toContain('memoryUsagePercent: usagePercent');
    expect(runnerSource).toContain('scene.callFunc("hs_onSystemEvent", event)');
  });

  it('reports the initial app-memory reading through the same path as later notifications', () => {
    const startup = runnerSource.slice(
      runnerSource.indexOf('protected createMainLoopContext'),
      runnerSource.indexOf('protected processMainLoopMessage'),
    );
    const notification = runnerSource.slice(
      runnerSource.indexOf('protected handleAppMemoryNotificationEvent'),
      runnerSource.indexOf('protected reportAppMemoryUsage'),
    );

    expect(startup).toMatch(/if memoryMonitor <> invalid and FindMemberFunction\(memoryMonitor, "GetMemoryLimitPercent"\) <> invalid[\s\S]*m\.reportAppMemoryUsage\(memoryMonitor\.GetMemoryLimitPercent\(\), scene\)[\s\S]*end if/);
    expect(notification).toContain('m.reportAppMemoryUsage(info.memoryUsagePercent, scene)');
  });

  it('keeps roDeviceInfo low-general-memory as a system-pressure fallback', () => {
    expect(runnerSource).toContain('deviceInfo.EnableLowGeneralMemoryEvent(true)');
    expect(runnerSource).toContain('data.memoryPressureSource = "roku-general-memory"');
    expect(runnerSource).toContain('data.memoryPressureScope = "system"');
    expect(runnerSource).toContain('data.nativeMemoryLevel = data.generalMemoryLevel');
  });

  it('falls back when the app-memory monitor declines registration and does not retain it', () => {
    const subscription = runnerSource.slice(
      runnerSource.indexOf('protected subscribeToLowMemoryEvent'),
      runnerSource.lastIndexOf('\n}'),
    );

    expect(subscription).toMatch(
      /isEventListenerEnabled = memoryMonitor\.EnableMemoryWarningEvent\(true\)[\s\S]*if not isEventListenerEnabled[\s\S]*deviceInfo\.EnableLowGeneralMemoryEvent\(true\)[\s\S]*memoryMonitor = invalid[\s\S]*return memoryMonitor/,
    );
  });

  it('removes the legacy runner globals', () => {
    expect(combinedSource).not.toContain('hs_run_main_loop');
    expect(combinedSource).not.toContain('hs_create_loop_runner');
    expect(combinedSource).not.toContain('hs_initialize_main_loop_runner');
    expect(combinedSource).not.toContain('export class MainLoopRunner');
    expect(combinedSource).not.toContain('new MainLoopRunner');
    expect(combinedSource).not.toContain('function hs_create_main_loop_context');
    expect(combinedSource).not.toContain('function hs_process_main_loop_message');
    expect(combinedSource).not.toContain('function hs_process_main_command');
    expect(combinedSource).not.toMatch(/preLoop|beforeWait|beforeLoop|onLoopIteration/);
  });
});
