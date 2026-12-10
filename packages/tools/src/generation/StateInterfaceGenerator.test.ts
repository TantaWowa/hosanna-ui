import { describe, it, expect } from 'vitest';
import * as ts from 'typescript';
import { StateInterfaceGenerator } from './StateInterfaceGenerator';

function getClass(source: string, className: string) {
	const sf = ts.createSourceFile('test.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	let found: ts.ClassDeclaration | undefined;
	sf.forEachChild(node => {
		if (ts.isClassDeclaration(node) && node.name?.text === className) {
			found = node;
		}
	});
	if (!found) throw new Error('Class not found');
	return { sf, cls: found! };
}

describe('StateInterfaceGenerator.generate', () => {
	it('emits interface fields for @state/@observable properties and infers types', () => {
		const src = `
		  function state(_: any){ return (t:any,p:any)=>{}; }
		  function observable(_: any){ return (t:any,p:any)=>{}; }
		  class ViewState {}
		  class MyView {
		    @state('x') name = 'a';
		    @observable('y') count = 1;
		    field = 42;
		    @state('hidden') protected hidden = 'z';
		  }
		`;
		const { sf, cls } = getClass(src, 'MyView');
		const members: ts.Node[] = [];
		const code = StateInterfaceGenerator.generate(cls, 'MyView', sf, members);

		expect(code).toContain('export interface MyViewState extends ViewState');
		expect(code).toContain('name?: string;');
		expect(code).toContain('count?: number;');
		expect(code).not.toContain('field?:');
		expect(code).not.toContain('hidden?:');
	});

	it('falls back to any when initializer/type not present', () => {
		const src = `
		  function state(_: any){ return (t:any,p:any)=>{}; }
		  class ViewState {}
		  class V { @state('x') foo; }
		`;
		const { sf, cls } = getClass(src, 'V');
		const members: ts.Node[] = [];
		const code = StateInterfaceGenerator.generate(cls, 'V', sf, members);
		expect(code).toContain('foo?: any;');
	});
});