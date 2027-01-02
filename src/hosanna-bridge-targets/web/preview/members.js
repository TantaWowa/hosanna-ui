// Measured on 4850X, OS 16.0.4. Discovery is a BrightScript capability
// check. Never search the renderer, a JS prototype or an app's field values.
const nodeMembers = new Map();
function register(kind, names) {
  for (const name of names.split(' ')) nodeMembers.set(name, kind);
}

register(
  'ifSGNodeField',
  'addfield addfields getfield getfields getfieldtypes hasfield observefield unobservefield ' +
    'observefieldscoped observefieldscopedex unobservefieldscoped removefields setfield setfields ' +
    'moveintofield movefromfield setref cangetref getref'
);
register(
  'ifSGNodeChildren',
  'update appendchild getchildcount getchildren removechild getparent createchild replacechild ' +
    'removechildren appendchildren getchild insertchild removechildrenindex removechildindex ' +
    'reparent createchildren replacechildren insertchildren getscene'
);
register('ifSGNodeFocus', 'hasfocus setfocus isinfocuschain');
register('ifSGNodeDict', 'findnode issamenode subtype callfunc issubtype parentsubtype clone');
register(
  'ifSGNodeBoundingRect',
  'boundingrect localboundingrect sceneboundingrect subboundingrect localsubboundingrect ' +
    'scenesubboundingrect ancestorboundingrect ancestorsubboundingrect'
);
register('ifAssociativeArray', 'count doesexist append keys items');

const stringOps = new Set(
  'len toint tofloat trim instr mid left right startswith endswith replace split tokenize'.split(' ')
);

export function memberInterface(value, kind, name) {
  if (typeof name !== 'string') return;
  const key = name.toLowerCase();
  switch (kind) {
    case 'roSGNode': {
      // These operations use the shared associative-array call path.
      if (['lookup', 'lookupci', 'addreplace'].includes(key)) return 'ifAssociativeArray';
      const owner = nodeMembers.get(key);
      if (owner && typeof Object.getOwnPropertyDescriptor(value, key)?.value === 'function') return owner;
      break;
    }
    case 'roSGNodeEvent':
      if (['getdata', 'getinfo', 'getfield', 'getnode', 'getrosgnode'].includes(key)) return 'ifSGNodeEvent';
      break;
    case 'roDeviceInfoEvent':
      if (key === 'getinfo') return 'ifroDeviceInfoEvent';
      break;
    case 'roAudioGuide':
    case 'roTextToSpeech':
    case 'roDeviceInfo':
    case 'roAppMemoryMonitor': {
      const method = Object.getOwnPropertyDescriptor(value, key)?.value;
      if (typeof method !== 'function' || method.brs) break;
      if (kind === 'roAppMemoryMonitor') {
        if (key === 'setmessageport') return 'ifSetMessagePort';
        if (key === 'getmessageport') return 'ifGetMessagePort';
      }
      return 'if' + kind.slice(2);
    }
    case 'roMessagePort':
      if (['getmessage', 'peekmessage', 'waitmessage'].includes(key)) return 'ifMessagePort';
      break;
    case 'roArray':
      if (key === 'slice') return 'ifArraySlice';
      if (key === 'join') return 'ifArrayJoin';
      if (['reverse', 'sort', 'sortby'].includes(key)) return 'ifArraySort';
      if (['append', 'clear', 'count', 'delete', 'peek', 'pop', 'push', 'shift', 'unshift'].includes(key))
        return 'ifArray';
      break;
    case 'roAssociativeArray':
      if (
        nodeMembers.get(key) === 'ifAssociativeArray' ||
        ['addreplace', 'clear', 'delete', 'lookup', 'lookupci', 'setmodecasesensitive'].includes(key)
      )
        return 'ifAssociativeArray';
      break;
    case 'Integer':
      if (key === 'tostr') return 'ifIntOps';
      break;
    case 'String':
      if (stringOps.has(key)) return 'ifStringOps';
      if (key === 'tostr') return 'ifToStr';
      break;
    case 'Boolean':
    case 'Float':
    case 'Double':
    case 'LongInteger':
      if (kind === 'Boolean' && key === 'getboolean') return 'ifBoolean';
      if (kind === 'Float' && key === 'getfloat') return 'ifFloat';
      if (key === 'tostr') return 'ifToStr';
      break;
  }
}
