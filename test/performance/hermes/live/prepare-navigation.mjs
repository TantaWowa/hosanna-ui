import ts from 'typescript';

// On the Ultra, first use of these input handlers spends several frames
// preparing lazy method bodies. An arrow in the entry scope is prepared at
// load time. Keep the real prototype methods and defaults. No fake key events.
const navigation = {
  RokuRemoteInputAdapter: ['onKeyEvent', 'dispatchKeyInputEvent', 'processKeyState'],
  InputAdapterManager: ['dispatchInputEvent'],
  FocusManager: ['handleInputEvent', 'reportInputEvent', 'shouldHandleNavigationInput',
    'copyInputEvent', 'copyInputEventBack', 'focusOnNextControlInDirection'],
  BaseView: ['onInputEvent'],
  CollectionViewView: ['onInputEvent', 'handleCollectionInputKey', 'handleKeyPressByDSL',
    'exitPointerFocusModeForKeyboard', 'handleHorizontalKeyPress', 'determineNextItemIndices',
    'startAnimatingBetweenIndices', 'setNextFocusTrackingFieldsWhenLeavingRow',
    'getTimeToTargetRow', 'getTimeToNextRow', 'getVirtualRowsCountToMove', 'renderCurrentRow',
    'animateBetweenIndices'],
  BaseCollectionViewLayout: ['getTargetItemIndexInHorizontalDirection'],
  CollectionViewEventDispatcher: ['dispatchInputEvent'],
  CollectionViewFocusManager: ['setNextFocusInfo', 'acceptFocusPercentTarget'],
  BaseCollectionViewRow: ['prepareForAnimationToItemIndex', 'configureForNextItem',
    'animateBetweenIndexesUsingTime', 'updateFocusTracker'],
  HorizontalFixedFocusAnimationStrategy: ['configureForNextItem'],
  VerticalFixedFocusAnimationStrategy: ['getCachedFocusedRowVirtualY'],
};

// Move only simple instance methods from top-level classes. The new receiver
// also replaces lexical this inside arrows. Leave anything with a second this
// binding, special method scope or a named class reference untouched.
function safe(node, className) {
  if (node.kind === ts.SyntaxKind.SuperKeyword || ts.isPrivateIdentifier(node) ||
      ts.isMetaProperty(node) || ts.isClassLike(node) ||
      (ts.isFunctionLike(node) && !ts.isArrowFunction(node))) return false;
  if (ts.isIdentifier(node) && ['arguments', 'eval', className].includes(node.text)) return false;
  return !ts.forEachChild(node, child => !safe(child, className));
}

export function prepareNavigation(file) {
  if (/__liveReceiver|__liveHandlers/.test(file.text)) throw new Error('Live handler name collision');
  const methods = new Map();
  const handlers = [];
  const printer = ts.createPrinter({
    removeComments: true,
  }, {
    substituteNode(_, node) {
      if (node.kind === ts.SyntaxKind.ThisKeyword) return ts.factory.createIdentifier('__liveReceiver');
      return node;
    },
  });
  for (const stmt of file.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      const cls = decl.initializer;
      if (!cls || !ts.isClassExpression(cls) || !ts.isIdentifier(decl.name)) continue;
      const key = decl.name.text.replace(/^_/, '');
      if (!Object.hasOwn(navigation, key)) continue;
      for (const member of cls.members) {
        if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name) ||
            !navigation[key].includes(member.name.text) || member.modifiers?.length ||
            member.asteriskToken || !member.body ||
            !member.parameters.every(p => ts.isIdentifier(p.name) && !p.dotDotDotToken &&
              (!p.initializer || safeDefault(p.initializer))) ||
            !safe(member.body, cls.name?.text)) continue;
        const args = member.parameters.map(p => ', ' + p.name.text).join('');
        const body = printer.printNode(ts.EmitHint.Unspecified, member.body, file);
        methods.set(member.body, `{ return __liveHandlers[${handlers.length}](this${args}); }`);
        handlers.push(`(__liveReceiver${args}) => ${body}`);
      }
    }
  }
  if (!handlers.length) return file;
  const parts = [`const __liveHandlers = [${handlers.join(',\n')}];\n`];
  let offset = 0;
  for (const [body, replacement] of methods) {
    parts.push(file.text.slice(offset, body.getStart(file)), replacement);
    offset = body.end;
  }
  parts.push(file.text.slice(offset));
  return ts.createSourceFile(file.fileName, parts.join(''), ts.ScriptTarget.ES2020);
}

// Closures created by a default expression can capture a later assignment
// to a parameter. Keep such methods together in their original scope.
function safeDefault(node) {
  return !ts.isFunctionLike(node) && !ts.isClassLike(node) &&
    !ts.forEachChild(node, child => !safeDefault(child));
}
