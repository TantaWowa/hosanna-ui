import { Lexer, Parser, TokenKind, WalkMode, type Token, type FunctionStatement } from 'brighterscript';
import { getBsConst } from 'brighterscript/dist/preprocessor/Manifest';
import { Preprocessor } from 'brighterscript/dist/preprocessor/Preprocessor';
import { PreprocessorParser } from 'brighterscript/dist/preprocessor/PreprocessorParser';
import { PreviewCompileError, type ScriptScope } from './diagnostics';
import type { PreviewSourceMap } from './source-map';

export interface Script {
  path: string;
  source: string;
  url?: string;
  original?: string;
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

  constructor(
    manifest = '',
    private readonly sceneGraph = false,
    private readonly sourceMap?: PreviewSourceMap
  ) {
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
      const key = /\.xml$/i.test(file.path) ? file.path + '#' + file.source : file.path;
      let script = this.scripts.get(key);
      if (!script) {
        script = compileFile(file, this.scripts.size, this.constants, this.sceneGraph, this.sourceMap);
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

function compileFile(
  script: Script,
  index: number,
  constants: Map<string, boolean>,
  sceneGraph: boolean,
  sourceMap?: PreviewSourceMap
) {
  const scopes: ScriptScope[] = [];
  const functions = new Map<string, FunctionStatement>();
  const file = script.path;
  const fail = (node, message: string): never => {
    throw new PreviewCompileError(script, message, node.range, scopes);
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
  for (const fn of parser.references.functionExpressions) {
    scopes.push({ range: fn.range, name: fn.functionStatement?.name?.text });
  }
  for (const d of parser.diagnostics) fail(d, d.message);
  const at = sourceMap?.addScript(script, scopes) ?? ((_node, code: string) => code);
  for (const stmt of parser.ast.statements) {
    if (stmt.constructor.name === 'CommentStatement' || stmt.constructor.name === 'LibraryStatement') continue;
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
    temporaries: string[],
    declared: string,
    uid = 0;
  const isFieldRead = value => kind(value) === 'DottedGetExpression' || kind(value) === 'IndexedGetExpression';
  const isTypeCall = call =>
    kind(call.callee) === 'VariableExpression' &&
    lower(call.callee.name) === 'type' &&
    (call.args.length === 1 || call.args.length === 2);
  const clearType = key => (typed.has(key) ? '_type_' + key + '=undefined;' : '');
  const fieldKey = field =>
    field.index ? emit(field.index) : at(field.name, JSON.stringify(lower(field.name)), field.name.text);
  const readTyped = field => at(field, 'R.readField(' + emit(field.obj) + ',' + fieldKey(field) + ')');
  // While discovering typed locals, only trace the sources of tags. When
  // emitting arithmetic, save each dynamic leaf once in evaluation order.
  // Pure numeric loops therefore need neither pairs nor a second evaluation.
  function scalar(node, generate = false): { value: string; tag: string } {
    const plain = (tag = '') => ({ value: generate ? emit(node) : '', tag });
    switch (kind(node)) {
      case 'VariableExpression':
        return plain(typed.has(lower(node.name)) ? '_type_' + lower(node.name) : '');
      case 'LiteralExpression':
        if (node.token.kind === TokenKind.LongIntegerLiteral) return plain('"LongInteger"');
        if (node.token.kind === TokenKind.DoubleLiteral) return plain('"Double"');
        if (node.token.kind === TokenKind.FloatLiteral) return plain('"Float"');
        break;
      case 'GroupingExpression':
        return scalar(node.expression, generate);
      case 'UnaryExpression':
        if (lower(node.operator) !== 'not') {
          const right = scalar(node.right, generate);
          return {
            value: generate ? at(node, '(' + node.operator.text + '(' + right.value + '))') : '',
            tag: arithmeticTag(right.tag),
          };
        }
        break;
      case 'BinaryExpression': {
        const operator = lower(node.operator).replace(/=$/, '');
        if (!['+', '-', '*', '/', '^', 'mod'].includes(operator)) break;
        const left = scalar(node.left, generate),
          right = scalar(node.right, generate);
        return {
          value: generate ? at(node, '((' + left.value + ') ' + op[operator] + ' (' + right.value + '))') : '',
          tag: arithmeticTag(left.tag, right.tag, operator === '/'),
        };
      }
      case 'CallExpression': {
        if (kind(node.callee) === 'VariableExpression') {
          const key = lower(node.callee.name);
          if (!locals.has(key)) {
            const result = functions.get(key)?.func.returnTypeToken?.text.toLowerCase();
            if (result === 'integer' || result === 'boolean' || result === 'string' || isTypeCall(node)) return plain();
          }
        }
        break;
      }
    }
    if (!needsPair(node)) return plain();
    if (!generate) return plain('dynamic');
    const temp = '_read' + uid++;
    temporaries.push(temp);
    return { value: '((' + temp + '=' + pair(node) + ')[0])', tag: temp + '[1]' };
  }
  function arithmeticTag(left: string, right = '', divide = false): string {
    if (left === '"Double"' || right === '"Double"') return '"Double"';
    if ((!left || left.startsWith('"')) && (!right || right.startsWith('"'))) {
      if (divide || left === '"Float"' || right === '"Float"') return '"Float"';
      return left || right;
    }
    return 'R.numericType(' + (left || 'undefined') + ',' + (right || 'undefined') + (divide ? ',true' : '') + ')';
  }
  function needsPair(node): boolean {
    if (kind(node) === 'GroupingExpression') return needsPair(node.expression);
    return isFieldRead(node) || kind(node) === 'CallExpression';
  }
  function pair(node): string {
    if (isFieldRead(node)) return readTyped(node);
    if (kind(node) === 'GroupingExpression') return pair(node.expression);
    if (kind(node) === 'CallExpression' && !(isTypeCall(node) && !locals.has('type'))) return taggedCall(node);
    const { value, tag } = scalar(node, true);
    return '[' + value + (tag ? ',' + tag : '') + ']';
  }
  function taggedCall(n): string {
    const c = n.callee;
    const args = n.args.map(arg => ',' + pair(arg)).join('');
    const target = isFieldRead(c)
      ? 'R.readMethod(' + pair(c.obj) + ',' + fieldKey(c)
      : 'R.invoke(' + emit(c) + ',undefined';
    return at(n, '(yield* ' + target + args + '))');
  }
  const jsstr = t => JSON.stringify(t.slice(1, -1).replaceAll('""', '"'));
  const key = t => (t.startsWith('"') ? JSON.parse(jsstr(t)) : t);
  const ref = k => (locals.has(k) ? '$' + k : k === 'm' ? 'm' : '(0,F.' + k + ')');
  function fn(n, name?: Token) {
    // Each function gets fresh locals. Unbound calls see the script space's m,
    // while methods called through an associative array retain that receiver.
    const outer = locals,
      outerTyped = typed,
      outerTemporaries = temporaries,
      outerDeclared = declared;
    temporaries = [];
    declared = JSON.stringify(n.returnTypeToken?.text.toLowerCase() ?? 'dynamic');
    // In a component a value can be passed to Type in a different script.
    // Keep tags on copies of parameters, fields, calls and numeric literals.
    // Numeric loop counters and integer accumulators stay unannotated.
    const assigned = new Set<string>();
    const queried = new Set<string>();
    typed = new Set<string>(sceneGraph ? n.parameters.map(p => lower(p.name)) : []);
    const assignments = [];
    locals = new Set<string>(n.parameters.map(p => lower(p.name)));
    n.body.walk(
      s => {
        if (kind(s) === 'AssignmentStatement') {
          locals.add(lower(s.name));
          assigned.add(lower(s.name));
          if (sceneGraph) assignments.push(s);
        }
        if (kind(s) === 'CallExpression' && isTypeCall(s) && kind(s.args[0]) === 'VariableExpression')
          queried.add(lower(s.args[0].name));
        if (kind(s) === 'ForEachStatement') {
          locals.add(lower(s.item));
          if (sceneGraph) typed.add(lower(s.item));
        }
        if (kind(s) === 'DimStatement') locals.add(lower(s.identifier));
        if (kind(s) === 'CatchStatement') locals.add(lower(s.exceptionVariable));
      },
      { walkMode: WalkMode.visitAll }
    );
    for (const key of assigned) if (!locals.has('type') && queried.has(key)) typed.add(key);
    if (sceneGraph) {
      // A loop may consume an assignment earlier than it appears in the source.
      let size: number;
      do {
        size = typed.size;
        for (const { name, value } of assignments) {
          if (scalar(value).tag) typed.add(lower(name));
        }
      } while (typed.size !== size);
    }
    const params = n.parameters.map(p => '$' + lower(p.name));
    // A defaulted trailing parameter leaves Function.length equal to the
    // number of BRS parameters. Calls with primitive arguments need no frame.
    const frame = sceneGraph ? 'if(_frame!==undefined)_frame=R.frame(_frame);' : '';
    const defaults = n.parameters
      .map((p, i) => {
        const param = params[i];
        if (!sceneGraph)
          return p.defaultValue ? 'if(arguments.length<=' + i + ')' + param + '=' + emit(p.defaultValue) + ';' : '';
        const tag = '_type_' + lower(p.name);
        const type = p.typeToken?.text.toLowerCase();
        const numeric = ['Integer', 'LongInteger', 'Float', 'Double'].find(name => name.toLowerCase() === type);
        let code = numeric ? '' : tag + '=_frame?.args[' + i + ']?.[1];';
        if (p.defaultValue)
          code =
            'if((_frame?.args.length??arguments.length)<=' +
            i +
            ')[' +
            param +
            ',' +
            tag +
            ']=' +
            pair(p.defaultValue) +
            ';' +
            (code ? 'else ' + code : '');
        if (type && type !== 'dynamic') {
          const name = JSON.stringify(type);
          code +=
            tag +
            '=' +
            (numeric ? JSON.stringify(numeric) : 'R.declaredType(' + name + ',' + param + ',' + tag + ')') +
            ';';
          if (['float', 'integer', 'longinteger'].includes(type))
            code += param + '=R.convertNumber(' + name + ',' + param + ');';
        }
        return code;
      })
      .join('');
    const vars = [...locals].filter(k => !n.parameters.some(p => lower(p.name) === k));

    const body = emit(n.body);
    const signature = params.map((param, i) => at(n.parameters[i].name, param, n.parameters[i].name.text));
    if (sceneGraph) signature.push('_frame=undefined');
    const output =
      at(n, 'function*', name?.text) +
      ' ' +
      (name ? at(name, 'F_' + name.text.toLowerCase(), name.text) : '') +
      '(' +
      signature.join(',') +
      '){\nconst m=this??R.global;let _left' +
      vars.map(k => ',$' + k).join('') +
      temporaries.map(t => ',' + t).join('') +
      [...typed].map(k => ',_type_' + k + (vars.includes(k) ? '="<uninitialized>"' : '')).join('') +
      ';\n' +
      frame +
      defaults +
      body +
      '\n}';
    locals = outer;
    typed = outerTyped;
    temporaries = outerTemporaries;
    declared = outerDeclared;
    return output;
  }
  const list = a =>
    a
      .filter(x => kind(x) !== 'CommentStatement')
      .map(emit)
      .join(',');
  function emit(n): string {
    if (!n) return '';
    const code = emitNode(n);
    if (!code || kind(n) === 'Block') return code;
    const identifier = kind(n) === 'VariableExpression' || kind(n) === 'AssignmentStatement';
    return at(n, code, identifier ? n.name.text : undefined);
  }
  function emitNode(n): string {
    switch (kind(n)) {
      case 'Block':
        return n.statements.map(emit).join('\n');
      case 'FunctionExpression':
        return sceneGraph ? 'Object.assign(' + fn(n) + ',{brs:true})' : '(' + fn(n) + ')';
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
        return (sceneGraph ? 'R.record({' : 'R.aa({') + list(n.elements) + '})';
      case 'AAMemberExpression':
        return (
          '[' + JSON.stringify(key(n.keyToken.text).toLowerCase()) + ']:' + (sceneGraph ? pair(n.value) : emit(n.value))
        );
      case 'ArrayLiteralExpression':
        if (sceneGraph)
          return (
            'R.array(' +
            n.elements
              .filter(x => kind(x) !== 'CommentStatement')
              .map(pair)
              .join(',') +
            ')'
          );
        return '[' + list(n.elements) + ']';
      case 'AssignmentStatement': {
        const key = lower(n.name);
        if (sceneGraph && typed.has(key)) {
          if (needsPair(n.value)) return '[$' + key + ',_type_' + key + ']=' + pair(n.value) + ';';
          const { value, tag } = scalar(n.value, true);
          return '$' + key + '=' + value + ';_type_' + key + '=' + (tag || 'undefined') + ';';
        }
        if (typed.has(key) && isFieldRead(n.value)) {
          return '[$' + key + ',_type_' + key + ']=' + readTyped(n.value) + ';';
        }
        return '$' + key + '=' + emit(n.value) + ';' + clearType(key);
      }
      case 'IndexedSetStatement':
      case 'DottedSetStatement':
        return (
          'R.set(' + emit(n.obj) + ',' + fieldKey(n) + ',' + (sceneGraph ? '...' + pair(n.value) : emit(n.value)) + ');'
        );
      case 'IndexedGetExpression':
        return 'R.get(' + emit(n.obj) + ',' + emit(n.index) + ')';
      case 'DottedGetExpression':
        return '(' + emit(n.obj) + ').' + at(n.name, lower(n.name), n.name.text);
      case 'CallExpression': {
        const c = n.callee;
        if (isTypeCall(n) && !locals.has('type')) {
          const arg = n.args[0];
          const version = n.args[1] ? ',' + emit(n.args[1]) : '';
          if (sceneGraph) return '(yield* R.result(R.typedPair(F.type,' + pair(arg) + version + ')))';
          if (isFieldRead(arg)) return '(yield* R.result(R.typed(F.type,...' + readTyped(arg) + version + ')))';
          if (kind(arg) === 'VariableExpression' && typed.has(lower(arg.name))) {
            return '(yield* R.result(R.typed(F.type,' + emit(arg) + ',_type_' + lower(arg.name) + version + ')))';
          }
        }
        if (sceneGraph && (isFieldRead(c) || n.args.some(arg => scalar(arg).tag))) return taggedCall(n) + '[0]';
        const args = list(n.args);
        const tail = args ? ',' + args : '';
        if (kind(c) === 'DottedGetExpression' || kind(c) === 'IndexedGetExpression') {
          const key = fieldKey(c);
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
          return 'R.bump(' + emit(v.obj) + ',' + emit(v.index) + ',' + (n.operator.text === '++' ? 1 : -1) + ');';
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
        if (sceneGraph) {
          const key = lower(n.item);
          return 'for([$' + key + ',_type_' + key + '] of R.entries(' + emit(n.target) + ')){\n' + emit(n.body) + '\n}';
        }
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
        if (sceneGraph && n.value) {
          if (['"float"', '"integer"', '"longinteger"', '"double"', '"boolean"'].includes(declared)) {
            return 'return R.finish(_frame,' + declared + ',' + emit(n.value) + ');';
          }
          return 'return R.finish(_frame,' + declared + ',...' + pair(n.value) + ');';
        }
        return 'return ' + emit(n.value) + ';';
      case 'DimStatement':
        return ref(lower(n.identifier)) + '=R.dim([' + list(n.dimensions) + ']);' + clearType(lower(n.identifier));
      case 'TryCatchStatement':
        return 'try{' + emit(n.tryBranch) + '}' + emit(n.catchStatement);
      case 'CatchStatement':
        return (
          'catch($' +
          lower(n.exceptionVariable) +
          '){' +
          clearType(lower(n.exceptionVariable)) +
          emit(n.catchBranch) +
          '}'
        );
      case 'ThrowStatement':
        return 'throw Error(' + emit(n.expression) + ');';
      case 'PrintStatement':
        if (sceneGraph)
          return (
            'R.printValues(' +
            n.expressions
              .filter(x => x.visitMode !== undefined)
              .map(pair)
              .join(',') +
            ');'
          );
        return 'R.print(' + list(n.expressions.filter(x => x.visitMode !== undefined)) + ');';
    }
    return fail(n, 'Unsupported ' + kind(n));
  }

  const declarations = Array.from(functions.values(), f => fn(f.func, f.name));
  const names = Array.from(functions.keys());
  const assignments = names.map(
    name => (sceneGraph ? 'F_' + name + '.brs=true;' : '') + 'F.' + name + '=F_' + name + ';'
  );
  const id = 'script' + index;
  return {
    id,
    names,
    code: 'function ' + id + '(R,F){\n' + declarations.join('\n') + '\n' + assignments.join('') + '}',
  };
}
