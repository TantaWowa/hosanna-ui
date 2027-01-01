import {
  isLiteralExpression,
  isReturnStatement,
  Lexer,
  Parser,
  TokenKind,
  WalkMode,
  type Token,
  type FunctionStatement,
} from 'brighterscript';
import { getBsConst } from 'brighterscript/dist/preprocessor/Manifest';
import { Preprocessor } from 'brighterscript/dist/preprocessor/Preprocessor';
import { PreprocessorParser } from 'brighterscript/dist/preprocessor/PreprocessorParser';

export interface Script {
  path: string;
  source: string;
}

// The lexer consumes the member dot in 42.toStr() as a trailing decimal point.
// Split adjacent tokens only. Strings, comments and the original offsets stay intact.
function tokensFor(tokens: Token[]): Token[] {
  return tokens.flatMap((token, i) => {
    const next = tokens[i + 1];
    if (
      token.kind !== TokenKind.FloatLiteral ||
      !/^\d+\.$/.test(token.text) ||
      next?.kind !== TokenKind.Identifier ||
      next.leadingWhitespace
    )
      return [token];
    const { start, end } = token.range;
    const dot = { ...end, character: end.character - 1 };
    return [
      { ...token, text: token.text.slice(0, -1), kind: TokenKind.IntegerLiteral, range: { start, end: dot } },
      { ...token, text: '.', kind: TokenKind.Dot, range: { start: dot, end } },
    ];
  });
}

// A script may be imported by many XML components. Emit its functions once,
// then bind a fresh receiver and function table for each component instance.
export class PreviewCompiler {
  private scripts = new Map<string, ReturnType<typeof compileFile>>();
  private readonly constants: Map<string, boolean>;

  constructor(manifest = '') {
    // Legacy Roku manifests contain apostrophe comments the full manifest parser rejects.
    const flags = /^bs_const=([^\r\n]*)/im.exec(manifest)?.[1] ?? '';
    this.constants = getBsConst(new Map([['bs_const', flags]]));
  }

  get code() {
    return Array.from(this.scripts.values(), s => s.code).join('\n');
  }
  get functions() {
    return Array.from(this.scripts.values()).reduce((n, s) => n + s.names.length, 0);
  }
  bind(files: Script[]) {
    const names = new Set<string>();
    const calls = [];
    for (const file of files) {
      const key = file.path.endsWith('.xml') ? file.path + '#' + file.source : file.path;
      let script = this.scripts.get(key);
      if (!script) {
        script = compileFile(file, this.scripts.size, this.constants);
        this.scripts.set(key, script);
      }
      for (const name of script.names) {
        if (names.has(name)) throw Error(file.path + ': Duplicate function ' + name);
        names.add(name);
      }
      calls.push(script.id + '(R,F);');
    }
    return { code: 'function(R,F={...R}){' + calls.join('') + 'return F;}', names };
  }
}

function compileFile(script: Script, index: number, constants: Map<string, boolean>) {
  const functions = new Map<string, FunctionStatement>();
  const file = script.path;
  const fail = (node, message: string): never => {
    throw Error(file + ':' + (node.range.start.line + 1) + ': ' + message);
  };

  const lex = Lexer.scan(script.source.replace(/\r\n?/g, '\n'));
  for (const d of lex.diagnostics) fail(d, d.message);
  let tokens = lex.tokens;
  if (script.source.includes('#')) {
    // Keep the original token ranges. Constants declared with #const are local to this file.
    const directives = new PreprocessorParser();
    const preprocessor = new Preprocessor();
    try {
      directives.parse(tokens);
      tokens = preprocessor.filter(directives.chunks, constants).processedTokens;
    } catch (error) {
      // Malformed directives and active #error statements throw after recording a diagnostic.
      if (!directives.diagnostics.length && !preprocessor.diagnostics.length) throw error;
    }
    for (const d of [...directives.diagnostics, ...preprocessor.diagnostics]) fail(d, d.message);
    // The parser can silently stop at a stray directive. Locate it in the unfiltered source.
    if (tokens.at(-1)?.kind !== TokenKind.Eof) {
      let depth = 0;
      for (const token of lex.tokens) {
        if (token.kind === TokenKind.HashIf) depth++;
        if ([TokenKind.HashElse, TokenKind.HashElseIf, TokenKind.HashEndIf].includes(token.kind)) {
          if (!depth) fail(token, 'Unexpected ' + token.text);
          if (token.kind === TokenKind.HashEndIf) depth--;
        }
      }
      throw Error(file + ': Incomplete conditional compilation');
    }
  }
  const parser = Parser.parse(tokensFor(tokens));
  for (const d of parser.diagnostics) fail(d, d.message);
  for (const stmt of parser.ast.statements) {
    if (stmt.constructor.name === 'CommentStatement' || stmt.constructor.name === 'LibraryStatement')
      continue;
    if (stmt.constructor.name !== 'FunctionStatement') fail(stmt, 'Unsupported ' + stmt.constructor.name);
    const f = stmt as FunctionStatement;
    const name = f.name.text.toLowerCase();
    if (functions.has(name)) fail(f, 'Duplicate function ' + name);
    functions.set(name, f);
  }
  const lower = t => t.text.toLowerCase().replace(/([a-z0-9_])[%!#$&]$/, '$1');
  const kind = n => n?.constructor.name;
  const op = {
    '=': '===',
    '<>': '!==',
    '+': '+',
    '-': '-',
    '*': '*',
    '/': '/',
    '<': '<',
    '>': '>',
    '<=': '<=',
    '>=': '>=',
    mod: '%',
    '<<': '<<',
    '>>': '>>',
    '^': '**',
  };
  let locals: Set<string>,
    typed: Set<string>,
    uid = 0;
  const isFieldRead = value => kind(value) === 'DottedGetExpression' || kind(value) === 'IndexedGetExpression';
  const isCallFunc = value =>
    kind(value) === 'CallExpression' &&
    kind(value.callee) === 'DottedGetExpression' &&
    lower(value.callee.name) === 'callfunc';
  const isTypeCall = call =>
    kind(call.callee) === 'VariableExpression' &&
    lower(call.callee.name) === 'type' &&
    (call.args.length === 1 || call.args.length === 2);
  const clearType = key => (typed.has(key) ? '_type_' + key + '=undefined;' : '');
  const readTyped = field =>
    isCallFunc(field)
      ? '(yield* R.readCall(' + emit(field.callee.obj) + ',' + list(field.args) + '))'
      : 'R.readField(' +
        emit(field.obj) +
        ',' +
        (field.index ? emit(field.index) : JSON.stringify(lower(field.name))) +
        ')';
  const jsstr = t => JSON.stringify(t.slice(1, -1).replaceAll('""', '"'));
  const key = t => (t.startsWith('"') ? JSON.parse(jsstr(t)) : t);
  const ref = k =>
    locals.has(k) ? '$' + k : k === 'm' ? '$self' : '(0,F.' + k + ')';
  function fn(n, name = '') {
    // Each function gets fresh locals. Unbound calls see the script space's m,
    // while methods called through an associative array retain that receiver.
    const outer = locals,
      outerTyped = typed;
    // Only keep a companion type slot for an assigned local whose
    // Type is queried in this function. Other reads stay plain JS.
    const assigned = new Set<string>();
    const queried = new Set<string>();
    locals = new Set<string>(n.parameters.map(p => lower(p.name)));
    n.body.walk(
      s => {
        if (kind(s) === 'AssignmentStatement') {
          locals.add(lower(s.name));
          assigned.add(lower(s.name));
        }
        if (kind(s) === 'CallExpression' && isTypeCall(s) && kind(s.args[0]) === 'VariableExpression')
          queried.add(lower(s.args[0].name));
        if (kind(s) === 'ForEachStatement') locals.add(lower(s.item));
        if (kind(s) === 'DimStatement') locals.add(lower(s.identifier));
        if (kind(s) === 'CatchStatement') locals.add(lower(s.exceptionVariable));
      },
      { walkMode: WalkMode.visitAll }
    );
    typed = new Set([...assigned].filter(key => !locals.has('type') && queried.has(key)));
    const params = n.parameters.map(p => '$' + lower(p.name));
    const defaults = n.parameters
      .filter(p => p.defaultValue)
      .map(
        p =>
          'if(arguments.length<=' +
          n.parameters.indexOf(p) +
          ') $' +
          lower(p.name) +
          '=' +
          emit(p.defaultValue) +
          ';'
      )
      .join('');
    const vars = [...locals].filter(k => !n.parameters.some(p => lower(p.name) === k));

    const body = emit(n.body);
    const output =
      'function*' +
      ' ' +
      (name ? 'F_' + name : '') +
      '(' +
      params.join(',') +
      '){\nconst $self=this??R.global;let _left' +
      vars.map(k => ',$' + k).join('') +
      [...typed].map(k => ',_type_' + k + (vars.includes(k) ? '="<uninitialized>"' : '')).join('') +
      ';\n' +
      defaults +
      body +
      '\n}';
    locals = outer;
    typed = outerTyped;
    return output;
  }
  const list = a =>
    a
      .filter(x => kind(x) !== 'CommentStatement')
      .map(emit)
      .join(',');
  function emit(n): string {
    if (!n) return '';
    switch (kind(n)) {
      case 'Block':
        return n.statements.map(emit).join('\n');
      case 'FunctionExpression':
        return '(' + fn(n) + ')';
      case 'CommentStatement':
        return '';
      case 'VariableExpression':
        return ref(lower(n.name));
      case 'LiteralExpression': {
        const s = n.token.text;
        if (n.token.kind === 'StringLiteral') return jsstr(s);
        if (lower(n.token) === 'invalid') return 'undefined';
        if (['True', 'False'].includes(n.token.kind)) return lower(n.token);
        let num = s.replace(/[%!#&]$/, '');
        if (/^&h/i.test(num)) return '(' + (parseInt(num.slice(2), 16) | 0) + ')';
        num = num.replace(/[dD]/, 'e');
        if (!Number.isFinite(+num)) return fail(n, 'Invalid number ' + s);
        return String(+num);
      }
      case 'AALiteralExpression':
        return 'R.aa({' + list(n.elements) + '})';
      case 'AAMemberExpression':
        return '[' + JSON.stringify(key(n.keyToken.text).toLowerCase()) + ']:' + emit(n.value);
      case 'ArrayLiteralExpression':
        return '[' + list(n.elements) + ']';
      case 'AssignmentStatement': {
        const key = lower(n.name);
        if (typed.has(key) && (isFieldRead(n.value) || isCallFunc(n.value))) {
          return '[$' + key + ',_type_' + key + ']=' + readTyped(n.value) + ';';
        }
        return '$' + key + '=' + emit(n.value) + ';' + clearType(key);
      }
      case 'IndexedSetStatement':
        return 'R.set(' + emit(n.obj) + ',' + emit(n.index) + ',' + emit(n.value) + ');';
      case 'IndexedGetExpression':
        return 'R.get(' + emit(n.obj) + ',' + emit(n.index) + ')';
      case 'DottedGetExpression':
        return '(' + emit(n.obj) + ').' + lower(n.name);
      case 'DottedSetStatement':
        return 'R.set(' + emit(n.obj) + ',' + JSON.stringify(lower(n.name)) + ',' + emit(n.value) + ');';
      case 'CallExpression': {
        const c = n.callee;
        if (isTypeCall(n) && !locals.has('type')) {
          const arg = n.args[0];
          const version = n.args[1] ? ',' + emit(n.args[1]) : '';
          if (isFieldRead(arg) || isCallFunc(arg))
            return '(yield* R.result(R.typed(F.type,...' + readTyped(arg) + version + ')))';
          if (kind(arg) === 'VariableExpression' && typed.has(lower(arg.name))) {
            return '(yield* R.result(R.typed(F.type,' + emit(arg) + ',_type_' + lower(arg.name) + version + ')))';
          }
        }
        const args = list(n.args);
        const tail = args ? ',' + args : '';
        if (kind(c) === 'DottedGetExpression' || kind(c) === 'IndexedGetExpression') {
          const key = c.index ? emit(c.index) : JSON.stringify(lower(c.name));
          return '(yield* R.result(R.method(' + emit(c.obj) + ',' + key + tail + ')))';
        }
        const call = emit(c) + '(' + args + ')';
        return '(yield* R.result(' + call + '))';
      }
      case 'ExpressionStatement':
        return emit(n.expression) + ';';
      case 'BinaryExpression': {
        const a = emit(n.left),
          b = emit(n.right),
          o = lower(n.operator).replace(/^([+*/-])=$/, '$1');
        if (o === '\\') return 'Math.trunc(' + a + ' / ' + b + ')';
        if (o === 'and' || o === 'or') {
          // Evaluate the left operand once. Only booleans short-circuit.
          return (
            '((_left=' +
            a +
            '),(typeof _left!=="number" && ' +
            (o === 'and' ? '!_left' : '_left') +
            ')?_left:R.' +
            o +
            '(_left,' +
            b +
            '))'
          );
        }
        if (!Object.hasOwn(op, o)) return fail(n, 'Unsupported operator ' + o);
        return '((' + a + ') ' + op[o] + ' (' + b + '))';
      }
      case 'GroupingExpression':
        return '(' + emit(n.expression) + ')';
      case 'UnaryExpression':
        if (lower(n.operator) === 'not') return 'R.not(' + emit(n.right) + ')';
        return '(' + n.operator.text + '(' + emit(n.right) + '))';
      case 'IncrementStatement': {
        const v = n.value;
        if (kind(v) === 'IndexedGetExpression')
          return (
            'R.bump(' + emit(v.obj) + ',' + emit(v.index) + ',' + (n.operator.text === '++' ? 1 : -1) + ');'
          );
        return emit(v) + n.operator.text + ';' + (kind(v) === 'VariableExpression' ? clearType(lower(v.name)) : '');
      }
      case 'IfStatement':
        return (
          'if(' +
          emit(n.condition) +
          '){\n' +
          emit(n.thenBranch) +
          '\n}' +
          (n.elseBranch ? 'else{\n' + emit(n.elseBranch) + '\n}' : '')
        );
      case 'ForEachStatement':
        return (
          'for($' +
          lower(n.item) +
          ' of R.each(' +
          emit(n.target) +
          ')){\n' +
          clearType(lower(n.item)) +
          emit(n.body) +
          '\n}'
        );
      case 'ForStatement': {
        const v = ref(lower(n.counterDeclaration.name)),
          id = uid++,
          step = 'step' + id,
          end = 'end' + id;
        return (
          '{' +
          emit(n.counterDeclaration) +
          'const ' +
          end +
          '=' +
          emit(n.finalValue) +
          ',' +
          step +
          '=' +
          (n.increment ? emit(n.increment) : '1') +
          ';for(;' +
          step +
          '>0?' +
          v +
          '<=' +
          end +
          ':' +
          v +
          '>=' +
          end +
          ';' +
          v +
          '+=' +
          step +
          (typed.has(lower(n.counterDeclaration.name))
            ? ',_type_' + lower(n.counterDeclaration.name) + '=undefined'
            : '') +
          '){\n' +
          emit(n.body) +
          '\n}}'
        );
      }
      case 'WhileStatement': {
        return 'while(' + emit(n.condition) + '){' + emit(n.body) + '}';
      }
      case 'ExitForStatement':
      case 'ExitWhileStatement':
        return 'break;';
      case 'ContinueStatement':
        return 'continue;';
      case 'ReturnStatement':
        return 'return ' + emit(n.value) + ';';
      case 'DimStatement':
        return ref(lower(n.identifier)) + '=R.dim([' + list(n.dimensions) + ']);' + clearType(lower(n.identifier));
      case 'TryCatchStatement':
        return 'try{' + emit(n.tryBranch) + '}' + emit(n.catchStatement);
      case 'CatchStatement':
        return (
          'catch($' +
          lower(n.exceptionVariable) +
          '){R.caught($' +
          lower(n.exceptionVariable) +
          ');' +
          clearType(lower(n.exceptionVariable)) +
          emit(n.catchBranch) +
          '}'
        );
      case 'ThrowStatement':
        return 'throw Error(' + emit(n.expression) + ');';
      case 'PrintStatement':
        return 'R.print(' + list(n.expressions.filter(x => x.visitMode !== undefined)) + ');';
    }
    return fail(n, 'Unsupported ' + kind(n));
  }

  const declarations = Array.from(functions, ([name, f]) => fn(f.func, name));
  const names = Array.from(functions.keys());
  const assignments = names.map(name => {
    const fn = functions.get(name)!.func;
    const declared = fn.returnTypeToken?.text.toLowerCase();
    // Whole floats and wide numbers are indistinguishable after conversion
    // to JavaScript Number. Retain their return kind for SceneGraph Type().
    const statement = fn.body.statements.length === 1 ? fn.body.statements[0] : undefined;
    const literal = isReturnStatement(statement) && isLiteralExpression(statement.value) && statement.value.token.kind;
    const numeric = ['float', 'double', 'longinteger'].includes(declared)
      ? declared
      : literal === TokenKind.DoubleLiteral
        ? 'double'
        : literal === TokenKind.LongIntegerLiteral
          ? 'longinteger'
          : undefined;
    const metadata = numeric ? 'F_' + name + '.numericType=' + JSON.stringify(numeric) + ';' : '';
    return metadata + 'F.' + name + '=F_' + name + ';';
  });
  const id = 'script' + index;
  return {
    id,
    names,
    code: 'function ' + id + '(R,F){\n' + declarations.join('\n') + '\n' + assignments.join('') + '}',
  };
}
