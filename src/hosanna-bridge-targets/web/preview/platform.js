import { WebRoAudioResource } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoAudioResource';
import { WebRoAppInfo } from '../brs/WebRoAppInfo';
import { WebRoRegistry } from '../brs/WebRoRegistry';
import { WebRoRegistrySection } from '../brs/WebRoRegistrySection';
import { WebSessionStore } from '../device/WebSessionStore';
import { WebRoDateTime } from '../brs/WebRoDateTime';
import { unzipSync, strFromU8 } from 'fflate';
import { cloneForTask } from './scripts.js';
import { catchError, throwError } from './exceptions.js';
import {
  portBinding,
  WebRoScreen,
  WebRoBitmap,
  WebRoCompositor,
  WebRoRegion,
  WebRoMessagePort,
  WebRoFont,
} from './draw.js';
import { deviceEvents } from './deviceEvents.js';
import { packageAssets } from './packageAssets.js';
import { copyField } from './nodeValues.js';
import { sceneGraph } from './scene.js';
import { waitForSplash } from './splash.js';
import { bitmapSet, controlEventCodes } from './sprites.js';
import { aa, runtime, ro, type } from './values.js';
const noop = () => {},
  yes = () => true,
  no = () => false;
function urlEvent(code, body) {
  return aa({
    [ro]: 'roUrlEvent',
    getresponsecode: () => code,
    getstring: () => body,
  });
}

// The bridge owns UTC conversion and the clock. BrightScript exposes both
// second and millisecond precision and omits fractions in the default ISO form.
function dateTime(clock = new WebRoDateTime()) {
  return aa({
    [ro]: 'roDateTime',
    [cloneForTask]: () => dateTime(clock.clone()),
    mark: () => clock.Mark(),
    tolocaltime: () => clock.ToLocalTime(),
    gettimezoneoffset: () => clock.GetTimeZoneOffset(),
    fromseconds: seconds => clock.FromSeconds(seconds),
    fromsecondslong: seconds => clock.FromSeconds(seconds),
    fromiso8601string: text => clock.FromISO8601String(text, true),
    asseconds: () => clock.AsSeconds(),
    assecondslong: () => clock.AsSeconds(),
    asmillisecondslong: () => clock.AsSeconds() * 1000 + clock.GetMilliseconds(),
    getyear: () => clock.GetYear(),
    getmonth: () => clock.GetMonth(),
    getdayofmonth: () => clock.GetDayOfMonth(),
    getlastdayofmonth: () => clock.GetLastDayOfMonth(),
    getdayofweek: () => clock.GetDayOfWeek(),
    getweekday: () => clock.GetWeekday(),
    gethours: () => clock.GetHours(),
    getminutes: () => clock.GetMinutes(),
    getseconds: () => clock.GetSeconds(),
    getmilliseconds: () => clock.GetMilliseconds(),
    toisostring: milliseconds => (milliseconds ? clock.ToISOString() : clock.ToISOString().replace(/\.\d+Z$/, 'Z')),
  });
}

// Native lists are snapshots. Keep the array representation for indexed
// reads and for each, and a cursor local to each enumeration.
function nativeList(names) {
  let index = 0;
  return Object.assign(names, {
    [ro]: 'roList',
    gethead: () => names[0],
    gettail: () => names.at(-1),
    getindex: () => names[index++],
    resetindex() {
      index = 0;
      return true;
    },
    toarray: () => names.slice(),
  });
}

export async function platform(canvas, { components, libraries, debug, timing }, signal) {
  const zip = unzipSync(new Uint8Array(await (await fetch('/assets.zip', { signal })).arrayBuffer()));
  const { paths, resolve, bytes, filesystem } = packageAssets(zip);
  function text(uri) {
    const data = bytes(uri);
    return data ? strFromU8(data) : '';
  }
  const fonts = new Map();
  const fontKey = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const ready = new Map();
  await Promise.all(
    paths.map(async (p, index) => {
      const data = zip[p];
      if (/\.(jpg|webp|png|jpeg)$/i.test(p)) {
        const im = await createImageBitmap(new Blob([data]));
        WebRoBitmap.setPreloadedImage(p, im, im.width, im.height);
        ready.set(p, im);
      }
      if (/\.(otf|ttf)$/i.test(p)) {
        const name = p.split('/').pop().split('.')[0];
        const family = 'pkgFont' + index;
        try {
          document.fonts.add(await new FontFace(family, data).load());
          fonts.set(fontKey(name), family);
          fonts.set('/' + p, family);
        } catch {
          console.warn('Cannot load package font ' + p);
        }
      }
    })
  );
  const manifest = text('manifest');
  const bitmap = uri => ready.get(resolve(uri));
  if (timing === 'native') await waitForSplash(canvas, manifest, bitmap, signal);
  // GetUIResolution reports the display even for an HD Scene. The Ultra
  // treats whitespace before '=' as part of the manifest key.
  const display = { width: 1920, height: 1080, name: 'FHD' };
  const resolutions = /^ui_resolutions=([^\r\n]*)/im.exec(manifest)?.[1];
  const resolution = resolutions
    ?.toLowerCase()
    .split(/[\s,]+/)
    .includes('fhd')
    ? display
    : { width: 1280, height: 720, name: 'HD' };
  const device = {
    getuiresolution: () => ({ ...display }),
    getmodel: () => '4850X',
    // Emulated Ultra profile, independent of the host OS or a connected Roku.
    getosversion: () => ({ major: '16', minor: '0', revision: '4', build: '00000' }),
    // Legacy ifDeviceInfo.GetVersion encodes a single major digit.
    getversion: () => '489.04E00000A',
    getgraphicsplatform: () => 'opengl',
    hasfeature: k => k === 'simulation_engine',
    getdisplayaspectratio: () => '16:9',
    getrandomuuid: () => crypto.randomUUID(),
    ismulticontrollerssupported: yes,
    getipaddrs: () => ({}),
    getmodeldisplayname: () => 'Ultra',
  };
  const store = new WebSessionStore();

  let graph, events;
  const localDevice = () => (events ??= deviceEvents(environment, () => graph, nativeList, signal));
  function make(t, a, b, c, d, e) {
    const obj = methods => Object.assign(Object.create(null), { [ro]: t }, methods);
    switch (t.toLowerCase()) {
      case 'rosgscreen':
      case 'rosgnode':
        graph ??= sceneGraph(canvas, components, environment, {
          debug,
          libraries,
          resolution,
          onClose() {
            events?.disconnect();
            graph = undefined;
          },
          bytes,
          bitmap,
          font: uri => fonts.get('/' + resolve(uri)),
        });
        return t.toLowerCase() === 'rosgscreen' ? graph.screen() : graph.node(a);
      case 'ropath':
        return obj({
          split: () => ({
            extension: a.slice(a.lastIndexOf('.')),
            parent: a.slice(0, a.lastIndexOf('/') + 1),
            filename: a.split('/').pop(),
          }),
        });
      case 'robitmap': {
        if (typeof a === 'string') {
          const p = resolve(a);
          if (!ready.has(p)) {
            console.warn('missing bitmap', a);
            return;
          }
          return new WebRoBitmap(p);
        }
        if (!a.width || !a.height || a.width > 8192 || a.height > 8192) return;
        return new WebRoBitmap({
          width: Math.trunc(a.width),
          height: Math.trunc(a.height),
          AlphaEnable: !!a.alphaenable,
        });
      }
      case 'roregion':
        return a ? new WebRoRegion(a, Math.trunc(b), Math.trunc(c), Math.trunc(d), Math.trunc(e)) : undefined;
      case 'roscreen':
        return b === 0 ? new WebRoBitmap({ width: 1, height: 1 }) : new WebRoScreen(b, c, canvas);
      case 'rocompositor':
        return new WebRoCompositor();
      case 'rofontregistry':
        return obj({
          register: yes,
          getfont: (name, ...args) =>
            new WebRoFont(fonts.get(fontKey(name)) ?? fonts.get(fontKey(name) + 'bold') ?? name, ...args),
          getdefaultfont: (...args) => new WebRoFont('Arial', ...args),
        });
      case 'roinvalid':
        return undefined;
      case 'rorenderthreadqueue':
        return graph?.renderQueue();
      case 'romessageport':
        return new WebRoMessagePort();
      case 'rotexturemanager':
        return undefined;
      case 'roassociativearray':
        return Object.create(null);
      case 'roarray':
        return [];
      case 'routils':
        return obj({
          [ro]: 'roUtils',
          issameobject: (left, right) => typeof left === 'object' && left === right,
          deepcopy(value) {
            if (typeof value === 'function') return;
            if (value && typeof value === 'object' && !['roArray', 'roAssociativeArray', 'roSGNode'].includes(type(value)))
              return;
            return copyField(value);
          },
        });
      case 'rodatetime':
        return dateTime();
      case 'rotimespan': {
        const span = (time = performance.now()) =>
          obj({
            [cloneForTask]: () => span(time),
            mark() {
              time = performance.now();
            },
            totalmilliseconds: () => Math.floor(performance.now() - time),
            totalseconds: () => Math.floor((performance.now() - time) / 1000),
          });
        return span();
      }
      case 'roremoteinfo':
        return obj({ hasfeature: no });
      case 'roaudioguide':
        return localDevice().guide();
      case 'rotexttospeech':
        return localDevice().speech();
      case 'roappmemorymonitor':
        return localDevice().monitor();
      case 'rodeviceinfo':
        return localDevice().device(device);
      case 'rofilesystem':
        return obj(filesystem);
      case 'roregex': {
        const re = new RegExp(a, b?.replace('g', '') || '');
        return obj({
          ismatch: s => re.test(s),
          match: s => Array.from(s.match(re) ?? []),
          matchall: s => Array.from(s.matchAll(new RegExp(re, 'g' + re.flags)), m => Array.from(m)),
          split: s => s.split(re),
          replace: (s, v) => s.replace(re, v),
          replaceall: (s, v) => s.replaceAll(new RegExp(re, 'g' + re.flags), v),
        });
      }
      case 'roinput':
        return obj(portBinding());
      case 'roappinfo':
        return new WebRoAppInfo(manifest);
      case 'roregistry': {
        const registry = new WebRoRegistry(store);
        return obj({
          [ro]: 'roRegistry',
          getsectionlist: () => nativeList(registry.GetSectionList()),
          getspaceavailable: () => registry.GetSpaceAvailable(),
          delete: name => registry.Delete(name),
          flush: () => registry.Flush(),
        });
      }
      case 'roregistrysection': {
        const section = new WebRoRegistrySection(a, store);
        return obj({
          [ro]: 'roRegistrySection',
          getkeylist: () => nativeList(section.GetKeyList()),
          exists: key => section.Exists(key),
          read: key => section.Read(key),
          readmulti: keys => environment.fromData(section.ReadMulti(keys)),
          write: (key, value) => section.Write(key, value),
          writemulti: data =>
            section.WriteMulti(
              Object.fromEntries(environment.each(data).map(key => [key, environment.get(data, key)]))
            ),
          delete: key => section.Delete(key),
          flush: () => section.Flush(),
        });
      }
      case 'roaudioplayer':
        return obj({
          ...portBinding(),
          setcertificatesfile: noop,
          initclientcertificates: noop,
          stop: noop,
        });
      case 'roaudioresource': {
        const data = bytes(a);
        if (!data) throw Error('Missing sound ' + a);
        const sound = new WebRoAudioResource(URL.createObjectURL(new Blob([data], { type: 'audio/wav' })), 2);
        return obj({
          maxsimulstreams: () => sound.MaxSimulStreams(),
          trigger: (volume = 100, channel = 0) => sound.Trigger(Math.max(0, Math.min(1, volume / 100)), channel),
          istriggered: () => sound.IsPlaying(),
          stop: () => sound.Stop(),
        });
      }
      case 'rostreamsocket':
        return obj({ setmessageport: noop, setaddress: noop, notifyreadable: noop, listen: no, eok: no });
      case 'rosocketaddress':
        return obj({ setport: noop });
      case 'roxmlelement': {
        const element = root =>
          obj({
            parse(source) {
              root = new DOMParser().parseFromString(source, 'application/xml').documentElement;
              return root.nodeName !== 'parsererror';
            },
            getname: () => root?.nodeName,
            gettext: () => root?.textContent,
            getnamedelements: name =>
              Array.from(root.children)
                .filter(child => child.nodeName === name)
                .map(element),
            getattributes: () =>
              environment.fromData(Object.fromEntries(Array.from(root.attributes, a => [a.name, a.value]))),
          });
        return element();
      }
      case 'rourltransfer': {
        let uri,
          status = 0;
        const binding = portBinding();
        let pending;
        return obj({
          ...binding,
          setport: binding.setmessageport,
          asyncgettostring() {
            if (pending || !uri) return false;
            const owner = graph;
            const task = graph?.activeTask;
            const request = { uri, port: binding.getmessageport() };
            pending = request;
            queueMicrotask(() => {
              if (pending !== request) return;
              pending = undefined;
              if (owner?.closed || task?.stopped) return;
              status = bytes(request.uri) ? 200 : 404;
              if (request.port && binding.getmessageport() === request.port)
                request.port.pushMessage(urlEvent(status, text(request.uri)));
            });
            return true;
          },
          asynccancel() {
            pending = undefined;
          },
          seturl(value) {
            uri = value;
          },
          gettostring() {
            status = bytes(uri) ? 200 : 404;
            if (status === 404) console.warn('No offline response. Check the URL and --resources archive.');
            return text(uri);
          },
          getresponsecode: () => status,
          asyncpostfromstring: no,
        });
      }
      case 'robytearray': {
        const arr = [];
        Object.assign(arr, {
          [ro]: 'roByteArray',
          readfile(p, start = 0, n) {
            const src = bytes(p);
            if (!src) return false;
            for (const x of src.subarray(start, n ? start + n : undefined)) arr.push(x);
            return true;
          },
          fromasciistring(s) {
            for (const x of new TextEncoder().encode(s)) arr.push(x);
          },
          toasciistring: () => strFromU8(Uint8Array.from(arr)),
          tohexstring: () => arr.map(v => v.toString(16).padStart(2, '0')).join(''),
        });
        return arr;
      }
      default:
        throw Error('Unsupported platform object ' + t);
    }
  }
  const environment = runtime(make, text, filesystem.findrecurse);
  environment.throwError = throwError;
  environment.catchError = catchError;
  environment.dfnewbitmapset = xml => bitmapSet(xml, make);
  environment.bsluniversalcontroleventcodes = controlEventCodes;
  return environment;
}
