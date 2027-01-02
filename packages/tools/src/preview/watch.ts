import {
  isAssignmentStatement,
  isCallExpression,
  isDottedGetExpression,
  isGroupingExpression,
  isIndexedGetExpression,
  isVariableExpression,
  type Parser,
  type Token,
  WalkMode,
} from 'brighterscript';

// Watches run again automatically on every pause. Limit them to a single
// expression and known read operations. Never call channel code or wait.
const functions = new Map([
  ['type', [1, 2]],
  ['getglobalaa', [0]],
  ['box', [1]],
  ['str', [1]],
  ['left', [2]],
  ['right', [2]],
  ['mid', [2, 3]],
  ['len', [1]],
  ['lcase', [1]],
  ['ucase', [1]],
  ['abs', [1]],
  ['int', [1]],
  ['fix', [1]],
  ['formatjson', [1]],
]);
const methods = new Map([
  ['lookup', [1]],
  ['lookupci', [1]],
  ['doesexist', [1]],
  ['getfield', [0, 1]],
  ['hasfield', [1]],
  ['findnode', [1]],
  ['getchildcount', [0]],
  ['getchild', [1]],
  ['getdata', [0]],
  ['subtype', [0]],
  ['count', [0]],
  ['tostr', [0]],
  ['len', [0]],
]);

export function watchExpression(parser: Parser, tokens: Token[]) {
  const [statement] = parser.ast.statements;
  if (
    parser.ast.statements.length !== 1 ||
    !isAssignmentStatement(statement) ||
    !isGroupingExpression(statement.value) ||
    statement.value.tokens.right !== tokens.at(-2)
  )
    throw Error('Expected one BrightScript expression');
  if (tokens.some(token => token.kind.startsWith('Question'))) throw Error('Unsupported optional access in Watch');
  statement.walk(
    node => {
      if (isCallExpression(node)) {
        const callee = node.callee;
        const calls = isVariableExpression(callee) ? functions : methods;
        if (!isVariableExpression(callee) && !isDottedGetExpression(callee))
          throw Error('Unsupported indirect call in Watch');
        const name = callee.name.text;
        const arity = calls.get(name.toLowerCase());
        if (!arity) throw Error('Unsupported Watch call: ' + name);
        if (!arity.includes(node.args.length)) throw Error('Wrong argument count for ' + name);
      } else if (isIndexedGetExpression(node) && node.additionalIndexes?.length) {
        throw Error('Use one index per bracket in Watch');
      } else if (
        ![
          'GroupingExpression',
          'BinaryExpression',
          'UnaryExpression',
          'LiteralExpression',
          'VariableExpression',
          'DottedGetExpression',
          'IndexedGetExpression',
          'ArrayLiteralExpression',
          'AALiteralExpression',
          'AAMemberExpression',
        ].includes(node.constructor.name)
      ) {
        throw Error('Unsupported Watch expression: ' + node.constructor.name);
      }
    },
    { walkMode: WalkMode.visitAll }
  );
  return statement.value.expression;
}
