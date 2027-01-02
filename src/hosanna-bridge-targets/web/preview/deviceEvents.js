import { WebRoDeviceInfo, videoModeForHeight } from '../brs/WebRoDeviceInfo';
import { WebRoHdmiStatus } from '../brs/WebRoHdmiStatus';
import { WebRoInput } from '../brs/WebRoInput';
import { WebDeviceEmulationState } from '../device-emulation/WebDeviceEmulationState';
import {
  readWebDeviceEmulationCommandEvent,
  WEB_DEVICE_EMULATION_COMMAND_EVENT,
} from '../device-emulation/web-device-emulation-commands';
import { portBinding } from './draw.js';
import { aa, ro } from './values.js';
import { sgMembers } from './valueTypes.js';

// These values are a local budget for exercising app code. Never inspect the
// browser heap, host voices, accessibility preferences or network interfaces.
const budget = 128 * 1024 * 1024;
const silent = { say: () => -1, silence: () => -1, flush() {} };

export function deviceEvents(environment, graph, list, signal, resolution) {
  const state = new WebDeviceEmulationState('roku-tv');
  if (!state.getSnapshot().presetId) state.applyProfile('roku-tv', 'rokufhd');
  const info = new WebRoDeviceInfo(state, {
    GetDisplayMode: videoModeForHeight(resolution.height),
  });
  signal.addEventListener('abort', () => info.dispose(), { once: true });
  const displayRecord = value => sgMembers(environment.fromData(value));
  const subscriptions = new Set();
  const inputs = new Set();
  let snapshot = state.getSnapshot();

  function command(event) {
    const input = readWebDeviceEmulationCommandEvent(event);
    const previous = snapshot.runtime;
    if (input?.type === 'patch') snapshot = state.patch(input.patch);
    else if (input?.type === 'reset') snapshot = state.reset();
    else if (input?.type === 'trigger') {
      if (input.trigger.type !== 'memoryPressure') return state.trigger(input.trigger);
      if (!snapshot.capabilities.memoryPressure.available) return;
      state.trigger(input.trigger);
      snapshot = state.getSnapshot();
      // Pressure can recur at the same level. Setting a level alone is silent.
      for (const entry of subscriptions) entry.warning(snapshot.runtime.memory);
      return;
    } else return;
    for (const entry of subscriptions) entry.changed(previous, snapshot.runtime);
  }
  window.addEventListener(WEB_DEVICE_EMULATION_COMMAND_EVENT, command, { signal });

  function disconnect() {
    for (const entry of subscriptions) entry.detach();
    for (const detach of inputs) detach();
  }
  signal.addEventListener('abort', disconnect, { once: true });

  // Subscriptions belong to one handle and one port. Binding from inside a
  // Task ties delivery to that run even if Main keeps the handle alive.
  function registration(monitor) {
    const port = portBinding();
    const masks = new Set();
    let cleanup;
    function detach() {
      subscriptions.delete(entry);
      cleanup?.delete(detach);
      cleanup = undefined;
      port.setmessageport(undefined);
    }
    function post(fields) {
      const info = environment.fromData(fields);
      port.getmessageport()?.pushMessage(
        aa({
          [ro]: monitor ? 'roAppMemoryNotificationEvent' : 'roDeviceInfoEvent',
          getinfo: () => info,
        })
      );
    }
    const entry = {
      detach,
      changed(before, after) {
        if (masks.has('audio') && before.accessibility.screenReaderEnabled !== after.accessibility.screenReaderEnabled)
          post({ audioGuideEnabled: after.accessibility.screenReaderEnabled, simulated: true });
        if (masks.has('internet') && before.network.internetReachable !== after.network.internetReachable)
          post({ internetStatus: after.network.internetReachable, simulated: true });
        if (masks.has('link') && before.network.linkStatus !== after.network.linkStatus)
          post({ linkStatus: after.network.linkStatus, simulated: true });
      },
      warning(memory) {
        if (!masks.has('memory')) return;
        post(
          monitor
            ? { memoryUsagePercent: memory.usagePercent, simulated: true }
            : { generalMemoryLevel: memory.level, simulated: true }
        );
      },
    };
    function enable(name, enabled) {
      if (!monitor && !port.getmessageport()) return false;
      if (enabled && name === 'memory' && !snapshot.capabilities.memoryPressure.available) return false;
      if (enabled) {
        if (name === 'internet' && !masks.has(name))
          post({ internetStatus: snapshot.runtime.network.internetReachable });
        masks.add(name);
      } else masks.delete(name);
      if (masks.size && port.getmessageport()) subscriptions.add(entry);
      else subscriptions.delete(entry);
      return true;
    }
    return {
      getmessageport: port.getmessageport,
      setmessageport(value) {
        detach();
        port.setmessageport(value);
        if (!port.getmessageport()) return;
        cleanup = graph()?.activeTask?.cleanup;
        cleanup?.add(detach);
        if (masks.size) subscriptions.add(entry);
        // The Ultra posts an audio output snapshot on every successful bind.
        if (!monitor) post({ Mode: '', Mute: true });
      },
      ...(monitor
        ? { enablememorywarningevent: enabled => enable('memory', enabled) }
        : {
            enableaudioguidechangedevent: enabled => enable('audio', enabled),
            enableinternetstatusevent: enabled => enable('internet', enabled),
            enablelinkstatusevent: enabled => enable('link', enabled),
            enablelowgeneralmemoryevent: enabled => enable('memory', enabled),
          }),
    };
  }

  const guideEnabled = () => snapshot.runtime.accessibility.screenReaderEnabled;
  const usage = () => Math.round(snapshot.runtime.memory.usagePercent);
  return {
    disconnect,
    input() {
      const source = new WebRoInput(state, environment.fromData);
      let cleanup;
      function detach() {
        inputs.delete(detach);
        cleanup?.delete(detach);
        cleanup = undefined;
        source.SetMessagePort(undefined);
      }
      return aa({
        [ro]: 'roInput',
        getmessageport: () => source.GetMessagePort(),
        setmessageport(value) {
          detach();
          source.SetMessagePort(value);
          if (!source.GetMessagePort()) return;
          cleanup = graph()?.activeTask?.cleanup;
          cleanup?.add(detach);
          inputs.add(detach);
        },
      });
    },
    guide: () => aa({ [ro]: 'roAudioGuide', ...silent }),
    speech: () =>
      aa({
        [ro]: 'roTextToSpeech',
        ...silent,
        ...portBinding(),
        isenabled: guideEnabled,
        getvoice: () => '',
        getlanguage: () => '',
        getrate: () => 0,
        getvolume: () => 0,
        getavailablevoices: () => list([]),
        getavailablelanguages: () => list([]),
        setvoice: () => false,
        setlanguage: () => false,
        setrate: () => false,
        setvolume: () => false,
      }),
    hdmi() {
      return new WebRoHdmiStatus({
        get isConnected() {
          return info.IsHDMIConnected();
        },
      });
    },
    device: profile =>
      aa({
        [ro]: 'roDeviceInfo',
        ...profile,
        ...registration(false),
        getuiresolution: () => displayRecord(info.GetUIResolution()),
        getsupportedgraphicsresolutions: () => info.GetSupportedGraphicsResolutions().map(displayRecord),
        getvideomode: () => info.GetVideoMode(),
        getdisplaymode: () => info.GetDisplayMode(),
        getdisplayaspectratio: () => info.GetDisplayAspectRatio(),
        getmodeltype: () => info.GetModelType(),
        ishdmiconnected: () => info.IsHDMIConnected(),
        candecodevideo: format => environment.fromData(info.CanDecodeVideo(format)),
        getdrminfoex: () => environment.fromData(info.GetDrmInfoEx()),
        isaudioguideenabled: guideEnabled,
        getinternetstatus: () => snapshot.runtime.network.internetReachable,
        getlinkstatus: () => snapshot.runtime.network.linkStatus,
        getgeneralmemorylevel: () => snapshot.runtime.memory.level,
      }),
    monitor: () =>
      aa({
        [ro]: 'roAppMemoryMonitor',
        ...registration(true),
        getmemorylimitpercent: usage,
        getchannelavailablememory: () => Math.floor((budget * (100 - usage())) / 100),
        getchannelmemorylimit: () =>
          sgMembers(
            environment.fromData({
              maxForegroundMemory: budget,
              maxBackgroundMemory: 0,
              maxRokuManagedHeapMemory: 0,
            })
          ),
      }),
  };
}
