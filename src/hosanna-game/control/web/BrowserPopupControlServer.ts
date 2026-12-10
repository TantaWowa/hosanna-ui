import type {
  Hs2dControlClientMessage,
  Hs2dControlServer,
  Hs2dControlServerEvent,
  Hs2dControlServerResponse,
  Hs2dControlServerStartOptions,
} from '../Hs2dControlProtocol';
import type { Hs2dControllerPresentation } from '../Hs2dControllerPresentation';

interface BrowserPopupControlServerOptions {
  window: Window;
  location: Location;
  channelName?: string;
  fetch?: typeof fetch;
}

const CONTROLLER_INFO_PATH = '/__hosanna-controller-info';

export interface OpenControllerPopupOptions {
  count?: number;
  playerIndex?: number;
}

export class BrowserPopupControlServer implements Hs2dControlServer {
  readonly name = 'browserPopupControl';
  private events: Hs2dControlServerEvent[] = [];
  private drainedEvents: Hs2dControlServerEvent[] = [];
  private readonly popups: Array<{ window: Window; playerIndex?: number }> = [];
  private channel?: BroadcastChannel;
  private relaySocket?: WebSocket;
  private sessionToken = '';
  private port = 0;
  private host = 'localhost';
  private controllerPresentation?: Hs2dControllerPresentation;

  constructor(private readonly options: BrowserPopupControlServerOptions) {
  }

  start(options: Hs2dControlServerStartOptions): void {
    this.sessionToken = options.sessionToken;
    this.port = options.port;
    this.host = options.host ?? this.options.location.hostname;
    if (this.channel) return;
    this.channel = new BroadcastChannel(this.getChannelName());
    this.channel.onmessage = (event) => {
      const data = event.data as { connectionId?: string; message?: Hs2dControlClientMessage };
      if (!data || !data.connectionId || !data.message) return;
      this.events.push({ type: 'message', connectionId: data.connectionId, message: data.message });
    };
    this.connectRelaySocket();
    this.discoverAdvertisedHost();
  }

  stop(): void {
    this.closePopups();
    if (this.channel) {
      this.channel.close();
      this.channel = undefined;
    }
    if (this.relaySocket) {
      this.relaySocket.close();
      this.relaySocket = undefined;
    }
  }

  drainEvents(): Hs2dControlServerEvent[] {
    const drained = this.events;
    this.events = this.drainedEvents;
    this.events.length = 0;
    this.drainedEvents = drained;
    return drained;
  }

  send(connectionId: string, response: Hs2dControlServerResponse): void {
    this.channel?.postMessage({ connectionId, response });
    this.sendRelay({ connectionId, response });
  }

  closeConnection(connectionId: string): void {
    this.channel?.postMessage({ connectionId, response: { type: 'rejected', reason: 'closed' } });
    this.sendRelay({ connectionId, response: { type: 'rejected', reason: 'closed' }, control: 'close' });
    this.events.push({ type: 'disconnect', connectionId });
  }

  getHttpOrigin(): string {
    return this.options.location.protocol + '//' + formatUrlHost(this.host) + ':' + String(this.port);
  }

  getWebSocketUrl(sessionToken: string): string {
    const protocol = this.options.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return protocol + '//' + formatUrlHost(this.host) + ':' + String(this.port) + '/ws?session=' + sessionToken;
  }

  setControllerPresentation(presentation?: Hs2dControllerPresentation): void {
    this.controllerPresentation = presentation;
    for (let i = 0; i < this.popups.length; i++) {
      const popup = this.popups[i];
      this.writePopup(popup.window, popup.playerIndex);
    }
  }

  openControllerPopup(playerIndex: number): boolean {
    const popup = this.options.window.open('', 'hs2d-controller-' + String(playerIndex), 'width=420,height=720,popup=yes');
    if (!popup) return false;
    const normalizedPlayerIndex = playerIndex >= 0 && playerIndex < 4 ? playerIndex : undefined;
    this.writePopup(popup, normalizedPlayerIndex);
    this.popups.push({ window: popup, playerIndex: normalizedPlayerIndex });
    return true;
  }

  openControllerPopups(options: OpenControllerPopupOptions = {}): number {
    const count = Math.max(1, Math.min(4, options.count ?? 1));
    for (let i = 0; i < count; i++) {
      const playerIndex = options.playerIndex === undefined ? i : options.playerIndex + i;
      this.openControllerPopup(playerIndex);
    }
    return count;
  }

  closePopups(): void {
    for (let i = 0; i < this.popups.length; i++) {
      this.popups[i].window.close();
    }
    this.popups.length = 0;
  }

  private writePopup(popup: Window, playerIndex?: number): void {
    popup.document.open();
    popup.document.write(this.createPopupHtml(playerIndex));
    popup.document.close();
  }

  sendControllerInput(playerIndex: number, control: string, phase: 'press' | 'held' | 'release' | 'axis', x = 0, y = 0): void {
    this.channel?.postMessage({
      connectionId: 'debugger-player-' + String(playerIndex),
      message: {
        type: 'hello',
        deviceId: 'debugger-player-' + String(playerIndex),
        label: 'Debugger P' + String(playerIndex + 1),
        requestedPlayerIndex: playerIndex,
      },
    });
    this.channel?.postMessage({
      connectionId: 'debugger-player-' + String(playerIndex),
      message: { type: 'input', playerIndex, control, phase, x, y, value: Math.max(Math.abs(x), Math.abs(y)), timestamp: Date.now() },
    });
  }

  private getChannelName(): string {
    return this.options.channelName ?? 'hs2d-controller-' + this.sessionToken;
  }

  private connectRelaySocket(): void {
    if (this.relaySocket) {
      this.relaySocket.close();
    }
    const socket = new WebSocket(this.getWebSocketUrl(this.sessionToken) + '&role=host');
    this.relaySocket = socket;
    socket.onmessage = (event) => {
      const data = JSON.parse(String(event.data)) as { type?: string; connectionId?: string; message?: Hs2dControlClientMessage };
      if (!data.connectionId) return;
      if (data.type === 'disconnect') {
        this.events.push({ type: 'disconnect', connectionId: data.connectionId });
        return;
      }
      if (data.message) {
        this.events.push({ type: 'message', connectionId: data.connectionId, message: data.message });
      }
    };
    socket.onerror = () => {
      this.events.push({ type: 'error', message: 'controller relay websocket error' });
    };
  }

  /** Adopt the dev server's phone-reachable address when the game uses localhost. */
  private discoverAdvertisedHost(): void {
    if (!isLoopbackHost(this.host)) return;
    const fetcher = this.options.fetch ?? this.options.window.fetch?.bind(this.options.window);
    if (!fetcher) return;
    fetcher(CONTROLLER_INFO_PATH, { cache: 'no-store' })
      .then(response => response.ok ? response.json() : undefined)
      .then((value: unknown) => {
        const discovered = typeof (value as { host?: unknown } | undefined)?.host === 'string'
          ? String((value as { host: string }).host).trim()
          : '';
        if (isSafeAdvertisedHost(discovered)) this.host = discovered;
      })
      .catch(() => undefined);
  }

  private sendRelay(message: { connectionId: string; response: Hs2dControlServerResponse; control?: 'close' }): void {
    if (this.relaySocket?.readyState === WebSocket.OPEN) {
      this.relaySocket.send(JSON.stringify(message));
    }
  }

  private createPopupHtml(playerIndex?: number): string {
    const channelName = this.getChannelName();
    const requested = playerIndex === undefined ? 'undefined' : String(playerIndex);
    const renderedBody = this.controllerPresentation
      ? this.controllerPresentation.renderHtml(playerIndex ?? 0, this.sessionToken)
      : this.createGenericControllerHtml();
    const systemControls = '<section class="system"><button data-hs2d-control="back">Back</button><button data-hs2d-control="ok" class="select-button">OK</button><button data-hs2d-control="start">Menu</button><button id="fullscreen" class="fullscreen-button" type="button">Full screen</button></section>';
    const body = renderedBody.indexOf('</main>') >= 0
      ? renderedBody.replace('</main>', systemControls + '</main>')
      : renderedBody + systemControls;
    return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><title>Hs2d Controller</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;-webkit-user-drag:none;-webkit-user-select:none;user-select:none}
html,body{height:100%;margin:0;overflow:hidden;overscroll-behavior:none;width:100%}
body{background:#07111f;color:#e2e8f0;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;position:fixed;touch-action:none}
main{box-sizing:border-box;display:flex;flex-direction:column;gap:18px;height:100dvh;min-height:100vh;overflow:hidden;padding:18px;position:relative;width:100vw}
.status{display:flex;justify-content:space-between}.surface{align-items:center;display:flex;flex:1;gap:24px;justify-content:space-between}
.stick{align-items:center;aspect-ratio:1;background:#0f172add;border:2px solid #64748b;border-radius:999px;box-shadow:inset 0 0 0 10px #02061766,0 12px 30px #0009;display:flex;justify-content:center;touch-action:none;width:min(46vw,260px)}
.stick span{background:radial-gradient(circle at 35% 30%,#7dd3fc,#0284c7 70%);border:2px solid #bae6fd;border-radius:999px;box-shadow:0 8px 18px #0009;height:42%;transform:translate(var(--x,0),var(--y,0));width:42%}
.buttons{display:grid;gap:12px;grid-template-columns:repeat(2,72px)}
button{appearance:none;background:#1e293be8;border:2px solid #64748b;border-radius:999px;color:#fff;font:inherit;font-weight:800;height:72px;letter-spacing:.04em;outline:none;touch-action:none}
button:active{filter:brightness(1.3);transform:scale(.96)}.primary{background:#2563eb;border-color:#93c5fd}
.system{display:flex;gap:12px;justify-content:center}.system button{border-radius:8px;height:48px;min-width:78px}.system .select-button{background:#2563eb;border-color:#93c5fd}.system .fullscreen-button{min-width:112px}@media(display-mode:fullscreen),(display-mode:standalone){.fullscreen-button{display:none}}
.gamepad-shell{isolation:isolate;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}
.gamepad-shell:before{background-position:center;background-repeat:no-repeat;background-size:cover;content:"";inset:0;position:absolute;z-index:-2}
.gamepad-shell:after{content:"";inset:0;pointer-events:none;position:absolute;z-index:-1}
.themed-status{align-items:center;font-size:12px;letter-spacing:.12em;position:relative;text-transform:uppercase;z-index:3}.themed-status #state{background:#020617aa;border:1px solid #ffffff2e;border-radius:999px;padding:6px 10px}
.gamepad-shell>.system{gap:6px;position:absolute;right:max(14px,env(safe-area-inset-right));top:48px;z-index:5}.gamepad-shell>.system button{background:#020617bb;border-color:#ffffff38;border-radius:999px;font-size:10px;height:32px;min-width:64px;padding:0 10px}
.hero-avatar{background:radial-gradient(circle,#f59e0b,#3f1d0b);border:2px solid #f8d58c;border-radius:12px;height:66px;image-rendering:pixelated;object-fit:contain;width:66px}

.gauntlet-controller:before{background-image:url('/asset-bundles/core/menu/screenshots/gauntlet-dungeon.png');filter:saturate(.78) contrast(1.12);transform:scale(1.04)}
.gauntlet-controller:after{background:linear-gradient(180deg,#080503b8 0,#120b08d9 37%,#050303d6 100%),repeating-linear-gradient(90deg,#0000 0 31px,#a57b4620 32px)}
.gauntlet-hud{align-items:center;background:linear-gradient(135deg,#21160eea,#49311ee8);border:2px solid #997244;border-radius:14px;box-shadow:inset 0 0 0 2px #1b0e07,0 12px 24px #0009;display:grid;gap:5px 10px;grid-template-columns:66px 1fr 86px;margin-top:22px;padding:10px;position:relative;z-index:2}
.gauntlet-identity{align-self:end;min-width:0}.gauntlet-identity .eyebrow{color:#d7b77b;display:block;font-size:9px;letter-spacing:.16em}.gauntlet-identity strong{display:block;font-family:Georgia,serif;font-size:20px;overflow:hidden;text-overflow:ellipsis;text-shadow:0 2px 3px #000;white-space:nowrap}
.gauntlet-stat{background:#0b0605a8;border:1px solid #8b653b;border-radius:7px;display:flex;flex-direction:column;gap:2px;padding:6px 8px}.gauntlet-stat span{color:#d7b77b;font-size:8px;letter-spacing:.13em}.gauntlet-stat b{font-size:16px}.gauntlet-stat i{font-style:normal}.health-stat{grid-column:2}.score-stat{grid-column:3;grid-row:1/span 2;text-align:right}.score-stat b{color:#ffe39b;font-size:20px}
.gauntlet-loot{color:#e7d8bd;display:flex;font-size:10px;gap:10px;grid-column:1/span 3;justify-content:space-between}.gauntlet-loot b{color:#ffd166}
.gauntlet-deck{bottom:max(18px,env(safe-area-inset-bottom));height:clamp(210px,40vh,300px);left:max(16px,env(safe-area-inset-left));position:absolute;right:max(16px,env(safe-area-inset-right));z-index:2}
.dungeon-stick{bottom:0;left:0;position:absolute;width:clamp(158px,46vw,220px)}
.dungeon-stick:before{color:#c9a66b;content:'MOVE';font-size:10px;font-weight:900;letter-spacing:.18em;position:absolute;top:-24px}
.gauntlet-actions{align-items:flex-end;bottom:0;display:flex;flex-direction:column;gap:12px;position:absolute;right:0}.gauntlet-actions button{box-shadow:inset 0 2px #fff3,0 12px 24px #000b}.inventory-button{background:linear-gradient(#55422c,#2c1e13);border-color:#a98454;border-radius:13px;height:54px;width:104px}.inventory-button span,.inventory-button small{display:block}.inventory-button small{color:#dbc59e;font-size:8px;margin-top:2px}.attack-button{align-items:center;background:radial-gradient(circle at 40% 30%,#ef6a3b,#8e1d14 68%,#4b0c09);border:3px solid #ffb29b;border-radius:999px;display:flex;flex-direction:column;height:clamp(136px,34vw,176px);justify-content:center;width:clamp(136px,34vw,176px)}.attack-button span{font-size:38px;line-height:1}.attack-button strong{font-size:15px;margin-top:8px}

.outrun-controller:before{background-image:url('/asset-bundles/core/menu/screenshots/outrun.png');filter:saturate(1.18) contrast(1.08);transform:scale(1.05)}
.outrun-controller:after{background:linear-gradient(180deg,#090c173d 0,#08101c78 40%,#050711e8 72%,#02030af5 100%)}
.outrun-hud{align-items:center;display:flex;gap:12px;justify-content:center;margin-top:28px;position:relative;z-index:2}
.speedometer{align-items:baseline;background:linear-gradient(145deg,#171922f2,#05060af5);border:3px solid #e3e7ef;border-radius:16px;box-shadow:inset 0 0 0 4px #2f3442,0 10px 28px #000b;display:grid;grid-template-columns:1fr auto;min-width:178px;padding:10px 14px}.speedometer span{color:#73e5ff;font-size:9px;grid-column:1/span 2;letter-spacing:.2em}.speedometer strong{color:#fff;font-family:'Arial Narrow',sans-serif;font-size:48px;font-style:italic;line-height:.9;text-shadow:0 0 12px #4edfff99}.speedometer small{color:#cbd5e1;font-size:10px;margin-left:5px}
.outrun-readouts{background:#090b11e8;border:2px solid #3f485d;border-radius:12px;display:grid;font-size:10px;gap:6px;min-width:118px;padding:10px}.outrun-readouts span{display:flex;justify-content:space-between}.outrun-readouts b{color:#fef08a}.outrun-readouts .turbo-readout{color:#70e8ff;font-weight:900;justify-content:center;text-shadow:0 0 8px #00c8ff}
.outrun-deck{bottom:max(18px,env(safe-area-inset-bottom));height:clamp(180px,35vh,250px);left:max(16px,env(safe-area-inset-left));position:absolute;right:max(16px,env(safe-area-inset-right));z-index:2}
.steering-controls{align-items:center;bottom:0;display:flex;gap:10px;left:0;position:absolute}.control-label{color:#a8b1c4;display:block;font-size:9px;font-weight:900;left:7px;letter-spacing:.18em;position:absolute;top:-22px}.outrun-stick{height:clamp(142px,35vw,190px);width:clamp(142px,35vw,190px)}.steering-controls .motion-toggle{font-size:10px;height:54px;width:94px}
.pedal-controls{align-items:flex-end;bottom:0;display:flex;gap:10px;position:absolute;right:0}.pedal-controls button{box-shadow:inset 0 2px #fff4,0 12px 24px #000b}.brake-button{background:linear-gradient(#5b2626,#250c0c);border-color:#f08b83;border-radius:14px;height:72px;width:76px}.brake-button small{font-size:10px}.throttle-button{background:linear-gradient(160deg,#44d978,#08752f);border-color:#a7f3c0;border-radius:18px;display:flex;flex-direction:column;height:132px;justify-content:center;width:96px}.throttle-button span{font-size:25px}.throttle-button strong{font-size:14px;margin-top:5px}
.motion-toggle{background:linear-gradient(#244766,#102333);border-color:#7dd3fc;border-radius:12px;height:54px;padding:0 14px}.motion-enabled .steering-controls button,.motion-enabled .stick{opacity:.18;pointer-events:none}

@media (max-height:540px){.gauntlet-hud{margin-top:2px;transform:scale(.86);transform-origin:top center}.gauntlet-deck{height:185px}.dungeon-stick{width:155px}.attack-button{height:130px;width:130px}.outrun-hud{margin-top:0;transform:scale(.82);transform-origin:top center}.outrun-deck{height:160px}}
</style></head><body>${body}
<script>
var channel = new BroadcastChannel(${JSON.stringify(channelName)});
var connectionId = 'debugger-player-' + (${requested} === undefined ? Math.random().toString(36).slice(2) : String(${requested}));
var playerIndex = -1;
var deviceId = connectionId;
var pressed = {};
var player = document.getElementById('player');
var state = document.getElementById('state');
var stick = document.querySelector('[data-hs2d-stick]') || document.getElementById('stick');
var motionToggle = document.querySelector('[data-hs2d-motion-toggle]');
var fullscreenButton = document.getElementById('fullscreen');
var activeStickPointerId = null;
var activeButtonPointers = {};
var motionConfig=null,motionEnabled=false,motionBaseline=null,latestDeviceMotion=null,lastMotionSentAt=0;
var landscapeFullscreenAttempted=false;
function post(message){ channel.postMessage({ connectionId: connectionId, message: message }); }
function input(control, phase, x, y, motion){ post({ type:'input', playerIndex:playerIndex, control:control, phase:phase, x:x||0, y:y||0, value:Math.max(Math.abs(x||0),Math.abs(y||0)), motion:motion, timestamp:Date.now() }); }
function applyState(presentation,clearPresentation){ if(clearPresentation){if(motionEnabled)disableMotion();motionConfig=null;if(motionToggle){motionToggle.hidden=true;motionToggle.textContent='Use motion';}return;} if(!presentation)return; motionConfig=presentation.motion||null; if(motionToggle){motionToggle.hidden=!motionConfig;motionToggle.textContent=motionEnabled?(motionConfig&&motionConfig.disableLabel||'Use joystick'):(motionConfig&&motionConfig.enableLabel||'Use motion');} if(!presentation.state)return; Object.keys(presentation.state).forEach(function(key){ Array.prototype.forEach.call(document.querySelectorAll('[data-hs2d-state="'+key+'"]'), function(node){ node.textContent=String(presentation.state[key]); }); }); }
channel.onmessage = function(event){ var data=event.data; if(!data || data.connectionId!==connectionId || !data.response) return; if(data.response.type==='paired'){ playerIndex=data.response.playerIndex; if(player) player.textContent='Player '+(playerIndex+1); if(state) state.textContent='Connected'; applyState(data.response.presentation,data.response.clearPresentation); } if(data.response.type==='presentation'){ applyState(data.response.presentation,data.response.clearPresentation); } if(data.response.type==='rejected' && state){ state.textContent='Rejected: '+data.response.reason; } };
post({ type:'hello', deviceId:deviceId, label:'Debugger Controller', requestedPlayerIndex:${requested} });
Array.prototype.forEach.call(document.querySelectorAll('[data-button],[data-hs2d-control]'), function(button){ var control=button.getAttribute('data-hs2d-control') || button.getAttribute('data-button'); if(!control) return; function releaseButton(e){ var pointerId=e&&e.pointerId!==undefined?String(e.pointerId):''; if(!pointerId||activeButtonPointers[pointerId]!==control) return; delete activeButtonPointers[pointerId]; if(e)e.preventDefault(); input(control,'release'); } button.addEventListener('pointerdown', function(e){ e.preventDefault(); maybeEnterLandscapeFullscreen(); var pointerId=String(e.pointerId); if(activeButtonPointers[pointerId]) return; activeButtonPointers[pointerId]=control; if(button.setPointerCapture)button.setPointerCapture(e.pointerId); input(control,'press'); }); button.addEventListener('pointerup',releaseButton); button.addEventListener('pointercancel',releaseButton); button.addEventListener('lostpointercapture',releaseButton); });
function isLandscape(){return window.matchMedia?window.matchMedia('(orientation: landscape)').matches:window.innerWidth>window.innerHeight;}
function isStandalone(){return(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||window.navigator.standalone===true;}
function fullscreenElement(){return document.fullscreenElement||document.webkitFullscreenElement;}
function requestControllerFullscreen(){if(fullscreenElement()||isStandalone())return;var target=document.documentElement;var request=target.requestFullscreen||target.webkitRequestFullscreen;if(!request){if(state)state.textContent='Add to Home Screen for full screen';updateFullscreenButton();return;}try{var result=target.requestFullscreen?target.requestFullscreen({navigationUI:'hide'}):target.webkitRequestFullscreen();if(result&&result.catch)result.catch(function(){if(state)state.textContent='Tap Full screen to hide browser controls';});}catch(e){if(state)state.textContent='Tap Full screen to hide browser controls';}}
function maybeEnterLandscapeFullscreen(){if(!isLandscape()||landscapeFullscreenAttempted||fullscreenElement()||isStandalone())return;landscapeFullscreenAttempted=true;requestControllerFullscreen();}
function updateFullscreenButton(){if(!fullscreenButton)return;var target=document.documentElement;var supported=!!(target.requestFullscreen||target.webkitRequestFullscreen);fullscreenButton.hidden=!!fullscreenElement()||isStandalone();fullscreenButton.textContent=supported?'Full screen':'Add to Home Screen';}
if(fullscreenButton)fullscreenButton.addEventListener('click',function(e){e.preventDefault();requestControllerFullscreen();});
document.addEventListener('fullscreenchange',updateFullscreenButton);document.addEventListener('webkitfullscreenchange',updateFullscreenButton);window.addEventListener('orientationchange',function(){landscapeFullscreenAttempted=false;updateFullscreenButton();});updateFullscreenButton();
if(motionToggle)motionToggle.addEventListener('click',function(e){e.preventDefault();if(motionEnabled)disableMotion();else enableMotion();});
function enableMotion(){if(!motionConfig)return;if(!window.isSecureContext){if(state)state.textContent='Motion requires HTTPS';return;}if(!window.DeviceOrientationEvent){if(state)state.textContent='Motion unavailable';return;}var requests=[];if(typeof window.DeviceOrientationEvent.requestPermission==='function')requests.push(window.DeviceOrientationEvent.requestPermission());if(window.DeviceMotionEvent&&typeof window.DeviceMotionEvent.requestPermission==='function')requests.push(window.DeviceMotionEvent.requestPermission());Promise.all(requests).then(function(results){for(var i=0;i<results.length;i++)if(results[i]!=='granted')throw new Error('denied');motionEnabled=true;motionBaseline=null;document.body.classList.add('motion-enabled');motionToggle.textContent=motionConfig.disableLabel||'Use joystick';window.addEventListener('deviceorientation',onOrientation);window.addEventListener('devicemotion',onMotion);}).catch(function(){if(state)state.textContent='Motion permission denied';});}
function disableMotion(){window.removeEventListener('deviceorientation',onOrientation);window.removeEventListener('devicemotion',onMotion);motionEnabled=false;motionBaseline=null;latestDeviceMotion=null;document.body.classList.remove('motion-enabled');if(motionToggle)motionToggle.textContent=motionConfig&&motionConfig.enableLabel||'Use motion';if(motionConfig)input(motionConfig.control,'release',0,0);}
function onMotion(e){latestDeviceMotion=e;}
function onOrientation(e){if(!motionEnabled||!motionConfig)return;var now=Date.now();if(now-lastMotionSentAt<32)return;var angle=screenAngle();var roll=screenRoll(e.beta,e.gamma,angle,latestDeviceMotion);if(roll===null)return;if(motionBaseline===null)motionBaseline=roll;var range=Math.max(10,Number(motionConfig.rangeDegrees)||45);var x=clamp(normalizeAngle(roll-motionBaseline)/range,-1,1);if(motionConfig.invertX)x=-x;lastMotionSentAt=now;input(motionConfig.control,'axis',x,0,motionSample(e,latestDeviceMotion,angle));}
function screenAngle(){return window.screen&&window.screen.orientation&&typeof window.screen.orientation.angle==='number'?window.screen.orientation.angle:(typeof window.orientation==='number'?window.orientation:0);}
function screenRoll(beta,gamma,angle,motion){var gravity=motion&&motion.accelerationIncludingGravity;if(gravity&&typeof gravity.x==='number'&&typeof gravity.y==='number'&&Math.abs(gravity.x)+Math.abs(gravity.y)>2)return Math.atan2(gravity.x,-gravity.y)*180/Math.PI;if(typeof beta!=='number'||typeof gamma!=='number')return null;angle=((angle%360)+360)%360;if(angle===90)return beta;if(angle===270)return -beta;if(angle===180)return -gamma;return gamma;}
function motionSample(o,m,angle){var r=m&&m.rotationRate,a=m&&m.acceleration,g=m&&m.accelerationIncludingGravity;return{orientationAlpha:num(o.alpha),orientationBeta:num(o.beta),orientationGamma:num(o.gamma),rotationAlpha:num(r&&r.alpha),rotationBeta:num(r&&r.beta),rotationGamma:num(r&&r.gamma),accelerationX:num(a&&a.x),accelerationY:num(a&&a.y),accelerationZ:num(a&&a.z),accelerationIncludingGravityX:num(g&&g.x),accelerationIncludingGravityY:num(g&&g.y),accelerationIncludingGravityZ:num(g&&g.z),interval:num(m&&m.interval),screenOrientation:angle};}
function num(v){return typeof v==='number'&&isFinite(v)?v:undefined;}function clamp(v,min,max){return Math.max(min,Math.min(max,v));}function normalizeAngle(v){while(v>180)v-=360;while(v< -180)v+=360;return v;}
function releaseAllButtons(){ Object.keys(activeButtonPointers).forEach(function(pointerId){ var control=activeButtonPointers[pointerId]; delete activeButtonPointers[pointerId]; input(control,'release'); }); }
function stickCenter(){ if(!stick)return; stick.style.setProperty('--x','0px'); stick.style.setProperty('--y','0px'); }
function stickBegin(e){ maybeEnterLandscapeFullscreen(); activeStickPointerId=e.pointerId; if(stick.setPointerCapture) stick.setPointerCapture(e.pointerId); stickMove(e); }
function stickMove(e){ if(activeStickPointerId===null || e.pointerId!==activeStickPointerId){ if(activeStickPointerId===null) stickCenter(); return; } e.preventDefault(); var r=stick.getBoundingClientRect(); var x=Math.max(-1,Math.min(1,((e.clientX-r.left)/r.width-.5)*2)); var y=Math.max(-1,Math.min(1,((e.clientY-r.top)/r.height-.5)*2)); stick.style.setProperty('--x',(x*48)+'px'); stick.style.setProperty('--y',(y*48)+'px'); input('leftStick','axis',x,y); }
function stickRelease(e){ if(activeStickPointerId===null){ stickCenter(); return; } if(e && e.pointerId!==undefined && e.pointerId!==activeStickPointerId) return; var pointerId=activeStickPointerId; activeStickPointerId=null; if(stick.releasePointerCapture && stick.hasPointerCapture && stick.hasPointerCapture(pointerId)) stick.releasePointerCapture(pointerId); stickCenter(); input('leftStick','release',0,0); }
if(stick){ stick.addEventListener('pointerdown', stickBegin); stick.addEventListener('pointermove', stickMove); stick.addEventListener('pointerup', stickRelease); stick.addEventListener('pointercancel', stickRelease); stick.addEventListener('lostpointercapture', stickRelease); stick.addEventListener('pointerleave', function(){ if(activeStickPointerId===null) stickCenter(); }); document.addEventListener('pointerup', stickRelease); document.addEventListener('pointercancel', stickRelease); }
window.addEventListener('blur',function(){ stickRelease(); releaseAllButtons(); });
document.addEventListener('visibilitychange',function(){ if(document.hidden){ stickRelease(); releaseAllButtons(); if(motionEnabled)disableMotion(); } });
['dblclick','contextmenu','dragstart','selectstart','gesturestart'].forEach(function(type){ document.addEventListener(type,function(e){ e.preventDefault(); },{passive:false}); });
var keys={ArrowUp:['leftStick',0,-1],KeyW:['leftStick',0,-1],ArrowDown:['leftStick',0,1],KeyS:['leftStick',0,1],ArrowLeft:['leftStick',-1,0],KeyA:['leftStick',-1,0],ArrowRight:['leftStick',1,0],KeyD:['leftStick',1,0],Enter:['a'],Space:['a'],Escape:['back'],Backspace:['back'],KeyJ:['b'],KeyK:['x'],KeyL:['y']};
window.addEventListener('keydown', function(e){ var b=keys[e.code]||keys[e.key]; if(!b||pressed[e.code]) return; pressed[e.code]=true; e.preventDefault(); input(b[0], b[0]==='leftStick'?'axis':'press', b[1], b[2]); });
window.addEventListener('keyup', function(e){ var b=keys[e.code]||keys[e.key]; if(!b) return; pressed[e.code]=false; e.preventDefault(); input(b[0], 'release', 0, 0); });
setInterval(function(){ post({ type:'heartbeat', timestamp:Date.now() }); }, 5000);
</script></body></html>`;
  }

  private createGenericControllerHtml(): string {
    return '<main><section class="status"><strong id="player">Pairing...</strong><span id="state">Connecting</span></section><section class="surface"><div id="stick" class="stick" data-hs2d-stick><span></span></div><div class="buttons"><button data-button="y">Y</button><button data-button="x">X</button><button data-button="b">B</button><button data-button="a" class="primary">A</button></div></section></main>';
  }
}

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

function isSafeAdvertisedHost(host: string): boolean {
  return host !== '' && host.length <= 253 && /^[a-zA-Z0-9.:[\]-]+$/.test(host);
}

function formatUrlHost(host: string): string {
  return host.indexOf(':') >= 0 && host[0] !== '[' ? '[' + host + ']' : host;
}
