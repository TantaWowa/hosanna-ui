import { basename, isAbsolute } from 'node:path';
import {
  CompoundAssignmentOperators,
  Lexer,
  Parser,
  TokenKind,
  WalkMode,
  isCallExpression,
  isDottedGetExpression,
  isVariableExpression,
  type Token,
  type FunctionStatement,
} from 'brighterscript';
import { DiagnosticCodeMap } from 'brighterscript/dist/DiagnosticMessages';
import { globalCallableMap } from 'brighterscript/dist/globalCallables';
import { getBsConst } from 'brighterscript/dist/preprocessor/Manifest';
import { Preprocessor } from 'brighterscript/dist/preprocessor/Preprocessor';
import { PreprocessorParser } from 'brighterscript/dist/preprocessor/PreprocessorParser';
import type { Script } from './input';
import { PreviewCompileError, type ScriptScope } from './diagnostics';
import type { PreviewSourceMap } from './source-map';
import { watchExpression } from './watch';

export type { Script } from './input';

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
  private prepared = 0;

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
    const scripts = [...this.scripts.values()];
    if (this.prepared !== scripts.length && this.sceneGraph && scripts.some(s => /moveintofield/i.test(s.input.source))) {
      // The same caller can be shared by two components with different
      // implementations. Only the complete channel knows all the possible
      // helpers. Re-lower just their callers, keeping the original map and
      // script identities. No second pass or retained ASTs in ordinary apps.
      const parsed = scripts.map(s => parseScript(s.input, this.constants));
      const graph = transferCallers(parsed);
      for (const [index, script] of scripts.entries()) {
        if (script.names.some(name => graph.movers.has(name)))
          script.code = compileFile(script.input, index, parsed[index], true, this.sourceMap, graph, script.at).code;
      }
    }
    this.prepared = scripts.length;
    return scripts.map(s => s.code).join('\n');
  }
  get functions() {
    return Array.from(this.scripts.values()).reduce((n, s) => n + s.names.length, 0);
  }
  bind(files: Script[], component?: { name: string; fields: string[] }) {
    const names = new Set<string>();
    const calls = [];
    const sources = [];
    for (const file of files) {
      const key = /\.xml$/i.test(file.path) ? file.path + '#' + file.source : file.path;
      let script = this.scripts.get(key);
      if (!script) {
        script = compileFile(file, this.scripts.size, parseScript(file, this.constants), this.sceneGraph, this.sourceMap);
        this.scripts.set(key, script);
      }
      for (const name of script.names) {
        if (names.has(name)) throw Error(file.path + ': Duplicate function ' + name);
        names.add(name);
      }
      calls.push(script.id + '(R,F);');
      if (script.source) sources.push(script.source);
    }
    if (this.sourceMap?.debug) {
      // A script can belong to several components. Record its owner at bind
      // time, even for a derived component with no declarations of its own.
      calls.push('_register(F,' + JSON.stringify({ component, sources }) + ');');
    }
    return { code: 'function(R,F={...R}){' + calls.join('') + 'return F;}', names };
  }
}

// BrighterScript registers these Library helpers alongside native globals.
// A library name follows normal script and local lookup on Roku.
const libraryHelpers = new Set([
  'roku_ads',
  'bslbrightscripterrorcodes',
  'bslgeneralconstants',
  'bsluniversalcontroleventcodes',
  'asciitohex',
  'hextoascii',
  'hextointeger',
  'dfnewbitmapset',
  'dfdrawmessage',
  'dfdrawimage',
  'dfsetupdisplayregions',
  'dfsetbackground',
]);

// Preserve source spelling for watches. A reserved JS identifier, a type
// suffix or a generated binding still needs an escaped name in the bundle.
const reserved = new Set(
  `arguments await break case catch class const continue debugger default delete do else enum eval export extends false
   finally for function if implements import in instanceof interface let new null package private protected public
   return static super switch this throw true try typeof var void while with yield m R F Math Object Error undefined`.split(
    /\s+/
  )
);

// Called synchronously by the existing Edge debug adapter tracker. Only the
// compiler output goes to Edge. Parse '=' in expression position, not as a write.
export function compileWatch(expression: string) {
  if (!expression.trim() || expression.length > 4096 || /[\r\n\0]/.test(expression))
    throw Error('Expected a single Watch expression of up to 4096 characters');
  const script = { path: 'Watch', source: 'result = (' + expression + ')' };
  return compileFile(script, 0, parseScript(script, new Map(), true), true).code;
}

function parseScript(script: Script, constants: Map<string, boolean>, watch = false) {
  const scopes: ScriptScope[] = [];
  const functions = new Map<string, FunctionStatement>();
  const file = script.path;
  const fail = (node, message: string): never => {
    if (watch) throw Error('Syntax error: ' + message);
    throw new PreviewCompileError(script, message, node.range, scopes);
  };

  const lex = Lexer.scan(script.source.replace(/\r\n?/g, '\n'));
  for (const d of lex.diagnostics) fail(d, d.message);
  let tokens = lex.tokens;
  if (watch && tokens.length > 512) throw Error('Watch expression is too complex');
  if (!watch && script.source.includes('#')) {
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
  // Match the preview's Ultra profile. Let the parser handle continued
  // argument lists so diagnostics and source maps retain their token ranges.
  const parser = Parser.parse(tokensFor(tokens), { minFirmwareVersion: '16.0.4' });
  for (const fn of parser.references.functionExpressions) {
    scopes.push({ range: fn.range, name: fn.functionStatement?.name?.text });
  }
  for (const d of parser.diagnostics) {
    // Roku accepts Run as a callable or parameter name. BrighterScript keeps
    // the original declaration in the AST and reports its exact token range.
    // Leave assignments, unrelated names and syntax errors untouched.
    if (d.code === DiagnosticCodeMap.cannotUseReservedWordAsIdentifier) {
      const isRun = (name?: Token) => name && name.range === d.range && name.text.toLowerCase() === 'run';
      if (
        parser.references.functionExpressions.some(
          fn => isRun(fn.functionStatement?.name) || fn.parameters.some(param => isRun(param.name))
        )
      )
        continue;
    }
    fail(d, d.message);
  }
  for (const stmt of watch ? [] : parser.ast.statements) {
    if (stmt.constructor.name === 'CommentStatement' || stmt.constructor.name === 'LibraryStatement') continue;
    if (stmt.constructor.name !== 'FunctionStatement') fail(stmt, 'Unsupported ' + stmt.constructor.name);
    const f = stmt as FunctionStatement;
    const name = f.name.text.toLowerCase();
    if (functions.has(name)) fail(f, 'Duplicate function ' + name);
    functions.set(name, f);
  }
  return { file, scopes, tokens, parser, fail, functions, watch };
}

// An alias can be held by a caller of a helper in another imported script.
// Follow references as well as calls: a function can be stored in a local or
// an AA and invoked under another name. Never change runtime name resolution.
function transferCallers(scripts: Iterable<ReturnType<typeof parseScript>>) {
  const movers = new Set<string>();
  const indirect = new Set<string>();
  const callers = new Map<string, { name: string; alias: boolean }[]>();
  for (const { functions } of scripts) {
    for (const [name, fn] of functions) {
      fn.func.body.walk(
        node => {
          if (
            isCallExpression(node) &&
            isDottedGetExpression(node.callee) &&
            node.callee.name.text.toLowerCase() === 'moveintofield'
          )
            movers.add(name);
          if (isVariableExpression(node)) {
            const key = node.name.text.toLowerCase();
            if (!callers.has(key)) callers.set(key, []);
            const alias = !isCallExpression(node.parent) || node.parent.callee !== node;
            callers.get(key).push({ name, alias });
          }
        },
        { walkMode: WalkMode.visitAll }
      );
    }
  }
  for (const key of movers) {
    for (const caller of callers.get(key) ?? []) {
      movers.add(caller.name);
      if (caller.alias) indirect.add(caller.name);
    }
  }
  return { movers, indirect };
}

function compileFile(
  script: Script,
  index: number,
  { file, scopes, tokens, parser, fail, functions, watch }: ReturnType<typeof parseScript>,
  sceneGraph: boolean,
  sourceMap?: PreviewSourceMap,
  transfers?: ReturnType<typeof transferCallers>,
  at = sourceMap?.addScript(script, scopes) ?? ((_node, code: string) => code)
) {
  const debug = sourceMap?.debug;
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
  const arithmetic = new Map([
    ['+', 'add'],
    ['-', 'subtract'],
    ['*', 'multiply'],
    ['/', 'divide'],
    ['\\', 'quotient'],
    ['mod', 'remainder'],
    ['^', 'power'],
  ]);
  const members = new Set<string>();
  let locals: Map<string, { id: string; name: string }>,
    argumentCount: number,
    integers: Set<string>,
    typed: Set<string>,
    temporaries: string[],
    declared: string,
    uid = 0;
  const optionalField = field =>
    field.dot?.kind === TokenKind.QuestionDot ||
    field.openingSquare?.kind === TokenKind.QuestionLeftSquare ||
    !!field.questionDotToken;
  const optionalCall = node => node.openingParen.kind === TokenKind.QuestionLeftParen;
  const isFieldRead = value => kind(value) === 'DottedGetExpression' || kind(value) === 'IndexedGetExpression';
  let indirect = false;
  const needsBindings = c =>
    kind(c) === 'VariableExpression' &&
    (transfers?.movers.has(lower(c.name)) || (indirect && locals.has(lower(c.name))));
  const isTypeCall = call =>
    kind(call.callee) === 'VariableExpression' &&
    lower(call.callee.name) === 'type' &&
    !optionalCall(call) &&
    (call.args.length === 1 || call.args.length === 2);
  const clearType = key => (typed.has(key) ? '_type_' + key + '=undefined;' : '');
  const fieldKey = field =>
    field.index ? emit(field.index) : at(field.name, JSON.stringify(lower(field.name)), field.name.text);
  function temporary(prefix: string) {
    const id = prefix + uid++;
    temporaries.push(id);
    return id;
  }
  // Optional access protects just this operation. Save the owner once and
  // keep the key and all its possible yields in the taken branch.
  function access(field, typed: boolean) {
    const read = (owner: string) => {
      const key = fieldKey(field);
      if (typed) return 'R.readField(' + owner + ',' + key + (field.index ? ')' : ',true)');
      return (field.index ? 'R.get(' : 'R.dot(') + owner + ',' + key + ')';
    };
    const owner = emit(field.obj);
    if (!optionalField(field) || scriptName(field.obj)) return read(owner);
    return guard(owner, read, typed ? '[undefined]' : 'undefined');
  }
  const readTyped = field => at(field, access(field, true));
  // An unassigned script name is distinct from a local holding invalid.
  const scriptName = node =>
    !watch && kind(node) === 'VariableExpression' && lower(node.name) !== 'm' && !locals.has(lower(node.name));
  function guard(owner: string, read: (ref: string) => string, fallback: string, tagged = false) {
    const ref = temporary('_base');
    return '((' + ref + '=' + owner + ')' + (tagged ? '[0]' : '') + '===undefined?' + fallback + ':' + read(ref) + ')';
  }

  function isInteger(node): boolean {
    switch (kind(node)) {
      case 'LiteralExpression':
        return node.token.kind === TokenKind.IntegerLiteral;
      case 'VariableExpression':
        return integers.has(lower(node.name));
      case 'GroupingExpression':
        return isInteger(node.expression);
      case 'BinaryExpression':
        return (
          ['+', '-', '*', 'mod'].includes(lower(node.operator).replace(/=$/, '')) &&
          isInteger(node.left) &&
          isInteger(node.right)
        );
      default:
        return false;
    }
  }
  function operation(node, operator: string, left: string, right: string, tag: string) {
    // Preserve primitive integer loops, including 32-bit overflow. A dynamic
    // divisor still needs the catchable zero check, even inside a loop.
    if (!tag && isInteger(node)) {
      if (operator === '*') return 'Math.imul(' + left + ',' + right + ')';
      if (operator !== 'mod' || (kind(node.right) === 'LiteralExpression' && Number(node.right.token.text)))
        return '(((' + left + ')' + op[operator] + '(' + right + '))|0)';
    }
    return 'R.' + arithmetic.get(operator) + '(' + left + ',' + right + (tag ? ',' + tag : '') + ')';
  }
  // While discovering typed locals, only trace the sources of tags. When
  // emitting arithmetic, save each dynamic leaf once in evaluation order.
  // Pure numeric loops therefore need neither pairs nor a second evaluation.
  function scalar(node, generate = false): { value: string; tag: string } {
    const plain = (tag = '') => ({ value: generate ? emit(node) : '', tag });
    switch (kind(node)) {
      case 'VariableExpression':
        if (watch) return plain('_lookup(' + JSON.stringify(lower(node.name)) + ')[1]');
        return plain(typed.has(lower(node.name)) ? '_type_' + lower(node.name) : '');
      case 'LiteralExpression':
        if (node.token.kind === TokenKind.LongIntegerLiteral) return plain('"LongInteger"');
        if (node.token.kind === TokenKind.DoubleLiteral) return plain('"Double"');
        if (node.token.kind === TokenKind.FloatLiteral) return plain('"Float"');
        break;
      case 'GroupingExpression':
        return scalar(node.expression, generate);
      case 'UnaryExpression': {
        const right = scalar(node.right, generate);
        if (node.operator.text === '+') return right;
        const op = lower(node.operator);
        const tag = arithmeticTag(right.tag, '', op);
        const method = op === 'not' ? 'not' : 'negate';
        const value = generate ? 'R.' + method + '(' + right.value + (tag ? ',' + tag : '') + ')' : '';
        return { value: generate ? at(node, value) : '', tag };
      }
      case 'BinaryExpression': {
        const operator = lower(node.operator).replace(/=$/, '');
        const logical = operator === 'and' || operator === 'or';
        if (!arithmetic.has(operator) && !logical) break;
        const left = scalar(node.left, generate),
          right = scalar(node.right, generate);
        let tag = arithmeticTag(left.tag, right.tag, operator);
        const mayJoin = operator === '+' && !isInteger(node) && !tag.startsWith('"');
        if (!generate) return plain(tag || (mayJoin ? 'dynamic' : ''));
        let input = tag;
        if (tag.startsWith('R.')) {
          // Compute promotion after both operands, once per operation.
          tag = '_kind' + uid++;
          temporaries.push(tag);
          input = tag + '=' + input;
        }
        if (logical) {
          // Only a Boolean left operand short-circuits. Do not consume a
          // right-hand tag from a previous iteration when it does.
          const stop = operator === 'and' ? 'false' : 'true';
          const value =
            '((_left=' +
            left.value +
            '),_left===' +
            stop +
            '?_left:R.logical("' +
            operator +
            '",_left,' +
            right.value +
            (input ? ',' + input : '') +
            '))';
          if (!tag) return { value: at(node, value), tag };
          const result = '_logical' + uid++;
          temporaries.push(result);
          return {
            value: at(node, '(' + result + '=' + value + ')'),
            tag: '(typeof ' + result + '==="boolean"?undefined:' + tag + ')',
          };
        }
        const value = operation(node, operator, left.value, right.value, input);
        if (mayJoin) {
          // A concatenation reports String and roString through the two
          // Type versions. Inspect the result without evaluating either input again.
          const sum = '_sum' + uid++;
          temporaries.push(sum);
          return {
            value: at(node, '(' + sum + '=' + value + ')'),
            tag: '(typeof ' + sum + '==="string"?R.textResult:' + (tag || 'undefined') + ')',
          };
        }
        return { value: at(node, value), tag };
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
  function arithmeticTag(left: string, right = '', operator = ''): string {
    if ((!left || left.startsWith('"')) && (!right || right.startsWith('"'))) {
      const wide = left === '"LongInteger"' || right === '"LongInteger"';
      const double = left === '"Double"' || right === '"Double"';
      const float = left === '"Float"' || right === '"Float"';
      if (['\\', 'and', 'or', 'not'].includes(operator)) return wide && !float && !double ? '"LongInteger"' : '';
      if (double || (wide && operator === '^')) return '"Double"';
      if (float) return '"Float"';
      if (wide) return '"LongInteger"';
      return operator === '/' ? '"Float"' : '';
    }
    return (
      'R.numericType(' + (left || 'undefined') + ',' + (right || 'undefined') + ',' + JSON.stringify(operator) + ')'
    );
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
  function moveBindings() {
    // A lazy reader sees reassignment and reentrant writes. No caller is
    // inspected until an actual transfer of a nested container.
    if (!temporaries.includes('_owners')) temporaries.push('_owners');
    return '(_owners??=[_frame,()=>_live(' + ref('m') + ')])';
  }
  function liveValues() {
    if (!temporaries.includes('_owners')) return '';
    const values = ['R.global', '_self', ...[...locals.keys()].filter(key => key !== 'm').map(ref)];
    for (const key of typed) values.push('_type_' + key);
    return 'function _live(_self){return [' + values.join(',') + ']}\n';
  }
  // A bare Len(text) binds the intrinsic even when len is also a value.
  // (len)(text) and len?(text) explicitly call that value.
  // Resolve at compile time. A conditional at the call adds an extra step
  // location in the debugger.
  function callRef(name: string) {
    // Keep the intrinsic out of the case-folded callback table. Only an
    // actual script declaration can supply a Task or observer named "run".
    if (name === 'run') return '(0,R.runScript)';
    return globalCallableMap.has(name) && !libraryHelpers.has(name) ? '(0,R.' + name + ')' : ref(name);
  }
  function callTarget(call, target = call.callee) {
    if (!isVariableExpression(call.callee) || optionalCall(call)) return emit(target);
    const name = call.callee.name;
    return at(name, callRef(lower(name)), debug ? undefined : name.text);
  }
  function taggedCall(n): string {
    let c = n.callee;
    while (kind(c) === 'GroupingExpression') c = c.expression;
    const args = n.args.map(arg => ',' + pair(arg)).join('');
    const optional = optionalCall(n);
    if (isFieldRead(c)) {
      let owner = pair(c.obj);
      if (!watch && (indirect || (c.name && lower(c.name) === 'moveintofield')))
        owner = 'R.withOwners(' + owner + ',' + moveBindings() + ')';
      const key = fieldKey(c);
      // No lookup can be invalidated by a literal or a local read. Keep
      // the usual direct method call for this common case.
      if (
        !watch &&
        !optional &&
        !optionalField(c) &&
        !c.index &&
        n.args.every(arg => kind(arg) === 'LiteralExpression' || kind(arg) === 'VariableExpression')
      )
        return at(n, '(yield* R.readMethod(' + owner + ',' + key + args + '))');
      const target = temporary('_method');
      const lookup = (base: string) => 'R.resolveMethod(' + base + ',' + key + ',' + !!c.index + ',' + optional + ')';
      const selected =
        optionalField(c) && !scriptName(c.obj) ? guard(owner, lookup, 'R.missingMethod()', true) : lookup(owner);
      const call = '(yield* R.readMethod(' + target + '.receiver,' + target + '.key' + args + '))';
      return at(n, '((' + target + '=' + selected + '),' + (optional ? target + '.skipped??' : '') + call + ')');
    }
    const invoke = (target: string) => {
      const start = needsBindings(c)
        ? 'R.moveCall(' + target + ',undefined,' + moveBindings()
        : 'R.invoke(' + target + ',undefined';
      return '(yield* ' + start + args + '))';
    };
    // Watch permits only read-only intrinsics. Optional calls read a value,
    // so keep their guard against invoking a local or script function.
    const callee = watch ? (optional ? 'F' : 'R') + '[' + JSON.stringify(lower(c.name)) + ']' : callTarget(n, c);
    if (!optional) return at(n, invoke(callee));
    // Named functions are resolved through the current script space.
    // A missing name or a built-in used as a variable is not an invalid local.
    if (watch || scriptName(c)) return at(n, invoke('R.scriptFunction(' + callee + ')'));
    return at(n, guard(callee, invoke, '[undefined]'));
  }
  const jsstr = t => JSON.stringify(t.slice(1, -1).replaceAll('""', '"'));
  const key = t => (t.startsWith('"') ? JSON.parse(jsstr(t)) : t);
  let receiver = 'm';
  const ref = k =>
    watch ? '_lookup(' + JSON.stringify(k) + ')[0]' : (locals.get(k)?.id ?? (k === 'm' ? receiver : '(0,F.' + k + ')'));
  function declare(token: Token) {
    const { text } = token;
    const key = lower(token);
    if (locals.has(key)) return;
    const original =
      debug && /^[a-z][a-z0-9_]*$/i.test(text) && !reserved.has(text) && !/^(?:F_|(?:step|end)\d+$)/.test(text);
    locals.set(key, { id: original ? text : '$' + key, name: text });
  }
  // Keep a lazy binding in the actual paused invocation, including suspended
  // Tasks. Capture the receiver and raw type tags rather than the inspection
  // proxy. V8 needs a reference to retain this debugger-only local.
  function frameReader() {
    const bindings = [...locals].filter(([key]) => key !== 'm');
    const entries = ['m', ...bindings.map(([key]) => key)].map(
      key => '[' + JSON.stringify(key) + ',' + ref(key) + (typed.has(key) ? ',_type_' + key : '') + ']'
    );
    // Keep the reference inside the reader. A statement in the outer
    // prologue would be a separate Step Into stop in Edge.
    return (
      'function _hstFrame(_run){void _hstFrame;return _watch(R,F,[' +
      entries.join(',') +
      '],_run,' +
      JSON.stringify(bindings.map(([, local]) => local.name)) +
      ',' +
      argumentCount +
      ')}'
    );
  }

  const callbacks: string[] = [];
  function fn(n, name?: Token) {
    // Each function gets fresh locals. Unbound calls see the script space's m,
    // while methods called through an associative array retain that receiver.
    const outer = locals,
      outerArguments = argumentCount,
      outerReceiver = receiver,
      outerTyped = typed,
      outerIntegers = integers,
      outerTemporaries = temporaries,
      outerDeclared = declared,
      outerIndirect = indirect;
    indirect = !!transfers?.movers.size && (!name || transfers.indirect.has(lower(name)));
    receiver = 'm';
    temporaries = [];
    declared = JSON.stringify(n.returnTypeToken?.text.toLowerCase() ?? 'dynamic');
    // In a component a value can be passed to Type in a different script.
    // Keep tags on copies of parameters, fields, calls and numeric literals.
    // Numeric loop counters and integer accumulators stay unannotated.
    const assigned = new Set<string>();
    const queried = new Set<string>();
    typed = new Set<string>(sceneGraph ? n.parameters.map(p => lower(p.name)) : []);
    const assignments = [];
    locals = new Map();
    for (const param of n.parameters) declare(param.name);
    argumentCount = locals.size - Number(locals.has('m'));
    n.body.walk(
      s => {
        if (kind(s) === 'AssignmentStatement') {
          declare(s.name);
          assigned.add(lower(s.name));
          if (sceneGraph) assignments.push(s);
        }
        if (kind(s) === 'CallExpression' && isTypeCall(s) && kind(s.args[0]) === 'VariableExpression')
          queried.add(lower(s.args[0].name));
        if (kind(s) === 'ForEachStatement') {
          declare(s.item);
          if (sceneGraph) typed.add(lower(s.item));
        }
        if (kind(s) === 'DimStatement') declare(s.identifier);
        if (kind(s) === 'CatchStatement') {
          declare(s.exceptionVariable);
          // A catch can replace an integer local with an associative array.
          if (sceneGraph) typed.add(lower(s.exceptionVariable));
        }
      },
      { walkMode: WalkMode.visitAll }
    );
    for (const key of assigned) if (!locals.has('type') && queried.has(key)) typed.add(key);
    // A variable is safe for direct integer arithmetic only if every
    // assignment is integer-valued, including every loop iteration.
    integers = new Set([...assigned].filter(name => !typed.has(name)));
    let count: number;
    do {
      count = integers.size;
      for (const { name, value } of assignments) {
        if (integers.has(lower(name)) && !isInteger(value)) integers.delete(lower(name));
      }
    } while (count !== integers.size);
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
    const params = n.parameters.map(p => ref(lower(p.name)));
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
          if (numeric) code += param + '=R.convertNumber(' + name + ',' + param + ');';
        }
        return code;
      })
      .join('');
    const vars = [...locals.keys()].filter(k => !n.parameters.some(p => lower(p.name) === k));

    if (debug) receiver = 'this';
    const body = emit(n.body);
    const signature = params.map((param, i) => at(n.parameters[i].name, param, n.parameters[i].name.text));
    const id = name ? 'F_' + name.text.toLowerCase() : debug ? 'F_$' : '';
    const header = at(n, 'function*', name?.text) + ' ' + (name ? at(name, id, name.text) : id);
    // Reassigning m changes only this invocation. Start with the method's
    // actual receiver, including when evaluating default arguments.
    const receiverLocal = vars.includes('m') ? ref('m') : undefined;
    const declarations = ['_left', ...vars.filter(k => k !== 'm').map(ref), ...temporaries];
    const tags = [...typed].map(k => '_type_' + k + (k !== 'm' && vars.includes(k) ? '="<uninitialized>"' : ''));
    const paramsFor = (names: string[]) => (sceneGraph ? [...names, '_frame=undefined'] : names).join(',');
    const initial = receiverLocal ? receiverLocal + '=m,' : '';
    const setup =
      'const m=this??R.global;let ' + initial + [...declarations, ...tags].join(',') + ';\n' + frame + defaults;
    let output: string;
    if (debug) {
      // V8 steps through each generated initializer, even inside an ignored
      // source range. Put all setup in its own frame and let the first
      // executable statement in the script body be the user's first line.
      const internal = [...(sceneGraph ? ['_frame'] : []), ...[...typed].map(k => '_type_' + k)];
      if (receiverLocal) internal.push(receiverLocal);
      // A default expression can itself call a suspending function.
      const suspend = n.parameters.some(p => p.defaultValue && kind(p.defaultValue) !== 'LiteralExpression');
      const prepare = `function${suspend ? '*' : ''} _${id}(${paramsFor(params)}){
        ${setup}${defaults.includes('_owners') ? liveValues() : ''}
        return ${suspend ? 'yield* ' : ''}${id}.call(m,_inspect(m),${[...internal, ...params].join(',')});
      }\n`;
      // Keep the real receiver as JS this. The visible m is a separate
      // watch view, never an input to a BrightScript operation.
      const implicit = sourceMap.generated(['m', ...internal].join(','), 'unmapped');
      const prologue = sourceMap.generated('var ' + declarations.join(',') + ';\n' + liveValues() + frameReader(), 'unmapped');
      // js-debug reads the V8 frame name directly. Keep the collision-safe
      // JS binding even when the original spelling is a reserved identifier.
      const owner = n.parent?.value === n ? n.parent : undefined;
      const label = name?.text ?? owner?.name?.text ?? (owner?.keyToken ? key(owner.keyToken.text) : '<anonymous>');
      const display = `Object.defineProperty(${id},"name",{value:${JSON.stringify(label)}});\n`;
      output =
        sourceMap.generated(prepare + display) +
        header +
        '(' +
        [implicit, ...signature].join(',') +
        '){\n' +
        prologue +
        '\n' +
        body +
        '\n}';
      if (!name) {
        // BrightScript callbacks have fresh locals and a dynamic receiver.
        // A nested JS function would let outer names shadow their debugger
        // watches after bundling. A script-level factory also keeps identity
        // distinct each time the expression is evaluated.
        const factory = '_callback' + callbacks.length;
        callbacks.push(sourceMap.generated(`function ${factory}(){\n${output}\nreturn _${id};}\n`));
        output = factory + '()';
      }
    } else {
      output = header + '(' + paramsFor(signature) + '){\n' + setup + liveValues() + body + '\n}';
    }
    receiver = outerReceiver;
    locals = outer;
    argumentCount = outerArguments;
    typed = outerTyped;
    integers = outerIntegers;
    temporaries = outerTemporaries;
    declared = outerDeclared;
    indirect = outerIndirect;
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
    // Only map debug identifiers at their declarations. A read and its
    // enclosing helper can share a source position, so naming both makes
    // js-debug evaluate R instead of items for R.get(items, index).
    const identifier = (!debug && kind(n) === 'VariableExpression') || kind(n) === 'AssignmentStatement';
    return at(n, code, identifier && !(debug && lower(n.name) === 'm') ? n.name.text : undefined);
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
        // Bare calls dispatch through callRef. A read, including an alias
        // or a grouped callee, cannot expose the Run intrinsic as a value.
        if (n.name.text.toLowerCase() === 'run') return fail(n, 'Builtin function call expected.');
        return ref(lower(n.name));
      case 'LiteralExpression': {
        const s = n.token.text;
        if (n.token.kind === 'StringLiteral') return jsstr(s);
        if (lower(n.token) === 'invalid') return 'undefined';
        if (['True', 'False'].includes(n.token.kind)) return lower(n.token);
        let num = s.replace(/[%!#&]$/, '');
        if (sceneGraph && n.token.kind === TokenKind.LongIntegerLiteral) {
          const value = BigInt.asIntN(64, BigInt(num.replace(/^&h/i, '0x')));
          return '(' + value + (Number.isSafeInteger(Number(value)) ? ')' : 'n)');
        }
        if (/^&h/i.test(num)) return '(' + (parseInt(num.slice(2), 16) | 0) + ')';
        num = num.replace(/[dD]/, 'e');
        if (!Number.isFinite(+num)) return fail(n, 'Invalid number ' + s);
        return String(sceneGraph && n.token.kind === TokenKind.FloatLiteral ? Math.fround(+num) : +num);
      }
      case 'AALiteralExpression':
        // A JS object would coalesce repeated spellings before the runtime
        // saw them. Keep every write, in order, including A, a, A.
        return sceneGraph ? 'R.record(' + list(n.elements) + ')' : 'R.aa({' + list(n.elements) + '})';
      case 'AAMemberExpression': {
        const token = n.keyToken;
        const name = token.kind === TokenKind.StringLiteral ? jsstr(token.text) : JSON.stringify(token.text.toLowerCase());
        if (sceneGraph) return name + ',' + pair(n.value);
        return '[' + JSON.stringify(key(token.text).toLowerCase()) + ']:' + emit(n.value);
      }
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
        // The debug frame exposes a case-insensitive view. Refresh it in
        // the same statement without feeding the proxy back into BRS.
        if (debug && key === 'm') {
          const raw = ref(key);
          const value = typed.has(key) ? '([' + raw + ',_type_m]=' + pair(n.value) + ')[0]' : raw + '=' + emit(n.value);
          return 'm=_inspect(' + value + ');';
        }
        if (sceneGraph && typed.has(key)) {
          // A second statement for the inferred type creates an extra V8
          // stop with no BRS location. In debug mode assign both together.
          if (debug || needsPair(n.value)) return '[' + ref(key) + ',_type_' + key + ']=' + pair(n.value) + ';';
          const { value, tag } = scalar(n.value, true);
          return ref(key) + '=' + value + ';_type_' + key + '=' + (tag || 'undefined') + ';';
        }
        if (typed.has(key) && isFieldRead(n.value)) {
          return '[' + ref(key) + ',_type_' + key + ']=' + readTyped(n.value) + ';';
        }
        return ref(key) + '=' + emit(n.value) + ';' + clearType(key);
      }
      case 'IndexedSetStatement':
      case 'DottedSetStatement':
        if (debug && n.name && kind(n.obj) === 'VariableExpression' && lower(n.obj.name) === 'm')
          members.add(n.name.text);
        // BrighterScript represents x[k()] += f() as a set with the
        // original read on the left of the binary expression. On Roku
        // the second k() selects the destination *after* f() returns.
        if (sceneGraph && CompoundAssignmentOperators.includes(n.value.operator?.kind))
          return 'R.assignResult(' + pair(n.value) + ',' + emit(n.obj) + ',' + fieldKey(n) + ');';
        return (
          (sceneGraph ? 'R.assign(' : 'R.set(') +
          emit(n.obj) +
          ',' +
          fieldKey(n) +
          ',' +
          (sceneGraph ? pair(n.value) : emit(n.value)) +
          ');'
        );
      case 'IndexedGetExpression':
      case 'DottedGetExpression':
        if (sceneGraph || n.index) return access(n, false);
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
        if (
          watch ||
          (sceneGraph &&
            (isFieldRead(c) ||
              kind(c) === 'GroupingExpression' ||
              optionalCall(n) ||
              needsBindings(c) ||
              (kind(c) === 'VariableExpression' && locals.has(lower(c.name))) ||
              n.args.some(arg => scalar(arg).tag)))
        )
          return taggedCall(n) + '[0]';
        const args = list(n.args);
        const tail = args ? ',' + args : '';
        if (kind(c) === 'DottedGetExpression' || kind(c) === 'IndexedGetExpression') {
          const key = fieldKey(c);
          return '(yield* R.result(R.method(' + emit(c.obj) + ',' + key + tail + ')))';
        }
        const call = callTarget(n) + '(' + args + ')';
        if (debug && kind(c) === 'VariableExpression' && !n.args.length) {
          // The initial yield* and function lookup both have earlier V8
          // break locations. Bind a no-argument call inside an expression
          // at dispatch without skipping evaluation of other expressions.
          return sourceMap.generated('(yield* R.', 'unmapped') + at(c, 'result', c.name.text) + '(' + call + '))';
        }
        return '(yield* R.result(' + call + '))';
      }
      case 'ExpressionStatement': {
        const call = n.expression;
        const target = call.callee;
        // V8 stops on the yield, the detached lookup and the generator
        // dispatch. Prepare the iterator on an unmapped line so both a
        // breakpoint and a step from the previous statement reach dispatch.
        // Never move a nested call, field read or other effect before a stop.
        if (
          debug &&
          kind(call) === 'CallExpression' &&
          !optionalCall(call) &&
          kind(target) === 'VariableExpression' &&
          !locals.has(lower(target.name)) &&
          // Native suspensions have no script frame to dispatch. Keep the
          // pause on the original call when stepping over the previous line.
          (functions.has(lower(target.name)) || (sceneGraph && !['sleep', 'wait'].includes(lower(target.name)))) &&
          call.range.start.line === call.range.end.line &&
          call.args.every(arg => kind(arg) === 'LiteralExpression' || kind(arg) === 'VariableExpression')
        ) {
          const name = lower(target.name);
          const iterator = '_call' + uid++;
          const args = call.args
            .map(arg => {
              const value = emitNode(arg);
              if (!sceneGraph) return value;
              const tag = scalar(arg).tag;
              return '[' + value + (tag ? ',' + tag : '') + ']';
            })
            .join(',');
          const bindings = needsBindings(target) ? ',' + moveBindings() : '';
          const start = sceneGraph ? `_prepare(R,${callRef(name)},[${args}]${bindings})` : `${callRef(name)}(${args})`;
          const setup = sourceMap.generated('const ' + iterator + '=' + start + ';\n', 'unmapped');
          return setup + at(target, 'yield* ' + iterator + ';', target.name.text);
        }
        return emit(call) + ';';
      }
      case 'BinaryExpression': {
        const o = lower(n.operator).replace(/^([+*/-])=$/, '$1');
        if (sceneGraph && (arithmetic.has(o) || o === 'and' || o === 'or')) return scalar(n, true).value;
        const a = emit(n.left),
          b = emit(n.right);
        if (sceneGraph && (o === '=' || o === '<>')) {
          // Invalid checks are common and never coerce the other operand.
          if (n.left.token?.kind !== TokenKind.Invalid && n.right.token?.kind !== TokenKind.Invalid)
            return (o === '<>' ? '!' : '') + 'R.equal(' + a + ',' + b + ')';
        }
        if (sceneGraph && ['<', '>', '<=', '>='].includes(o) && !(isInteger(n.left) && isInteger(n.right)))
          return '(R.order(' + a + ',' + b + ')' + o + '0)';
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
        if (sceneGraph) return scalar(n, true).value;
        if (lower(n.operator) === 'not') return 'R.not(' + emit(n.right) + ')';
        return '(' + n.operator.text + '(' + emit(n.right) + '))';
      case 'IncrementStatement': {
        const v = n.value;
        if (kind(v) === 'IndexedGetExpression' || (sceneGraph && kind(v) === 'DottedGetExpression'))
          return (
            'R.bump(' +
            emit(v.obj) +
            ',' +
            fieldKey(v) +
            ',' +
            (n.operator.text === '++' ? 1 : -1) +
            (v.index ? ');' : ',true);')
          );
        if (sceneGraph && kind(v) === 'VariableExpression') {
          const key = lower(v.name);
          const name = emit(v);
          const delta = n.operator.text === '++' ? '1' : '-1';
          if (typed.has(key))
            return '[' + name + ',_type_' + key + ']=R.increment(' + name + ',_type_' + key + ',' + delta + ');';
          return name + '=R.add(' + name + ',' + delta + ');';
        }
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
          return (
            'for([' + ref(key) + ',_type_' + key + '] of R.entries(' + emit(n.target) + ')){\n' + emit(n.body) + '\n}'
          );
        }
        return (
          'for(' +
          ref(lower(n.item)) +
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
          (n.increment
            ? sceneGraph
              ? 'R.convertNumber("integer",' + emit(n.increment) + ')'
              : emit(n.increment)
            : '1') +
          ';for(;' +
          step +
          '>0?' +
          v +
          '<=' +
          end +
          ':' +
          // A fractional step can convert to zero. Never enter a descending
          // loop when its counter cannot advance.
          (n.increment ? step + '<0&&' : '') +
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
      case 'CatchStatement': {
        const key = lower(n.exceptionVariable);
        sourceMap?.includeBacktrace();
        // BrightScript assigns the enclosing local. A JS catch parameter
        // would shadow it, including in the debugger's frame reader.
        const assign = ref(key) + '=R.catchError(_error)';
        const bind = debug && key === 'm' ? 'm=_inspect(' + assign + ')' : assign;
        return 'catch(_error){' + bind + ';' + clearType(key) + emit(n.catchBranch) + '}';
      }
      case 'StopStatement':
        return 'debugger;';
      case 'ThrowStatement':
        return 'throw R.throwError(' + emit(n.expression) + ');';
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

  if (watch) {
    locals = new Map();
    integers = new Set();
    temporaries = ['_left'];
    const result = pair(watchExpression(parser, tokens));
    const code = '_hstFrame.call(this,function*(R,F,_lookup){let ' + temporaries.join(',') + ';return ' + result + '})';
    return { code, id: '', names: [] as string[], input: script, at };
  }

  const declarations = Array.from(functions.values(), f => fn(f.func, f.name));
  const names = Array.from(functions.keys());
  const assignments = names.map(name => {
    const fn = (debug ? '_F_' : 'F_') + name;
    return (sceneGraph ? fn + '.brs=true;' : '') + 'F.' + name + '=' + fn + ';';
  });
  const id = (debug ? '_script' : 'script') + index;
  const bindings = assignments.join('');
  return {
    input: script,
    at,
    id,
    names,
    source: debug
      ? {
          file: isAbsolute(file) ? basename(file) : file,
          functions: Array.from(functions.values(), f => [f.name.text, f.name.range.start.line + 1]),
          members: [...members],
        }
      : undefined,
    code:
      'function ' +
      id +
      '(R,F){\n' +
      [...declarations, ...callbacks].join('\n') +
      '\n' +
      (debug ? sourceMap.generated(bindings) : bindings) +
      '}',
  };
}
