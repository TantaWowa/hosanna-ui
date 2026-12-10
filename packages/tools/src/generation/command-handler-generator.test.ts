import { describe, it, expect } from 'vitest';
import { generateCommandHandlerFromSources } from './command-handler-generator';

const root = '/virtual/src';

describe('command-handler-generator.generateCommandHandlerFromSources', () => {
  it('builds handler map and enums from decorated class', () => {
    const files = [
      {
        fileName: `${root}/async/HttpCommands.ts`,
        contents: `
          function commandCategory(_: string){ return (t:any)=>t; }
          function command(_: string){ return (t:any,p:any,d:any)=>{}; }

          @commandCategory('Http')
          export class HttpCommands {
            @command('Get')
            get() {}
            @command('Post')
            post() {}
          }
        `
      }
    ];

    const { mapContent, enumsContent, handlerMap, functionMap } = generateCommandHandlerFromSources(
      files,
      root,
      `${root}/AsyncManager-generated-map.ts`
    );

    expect(handlerMap).toEqual({ Http: 'HttpCommands' });
    expect(functionMap).toEqual({ Http: { Get: 'get', Post: 'post' } });
    expect(mapContent).toContain("import { HttpCommands } from '@hs-src/async/HttpCommands'");
    expect(mapContent).toContain('const handlerMap =');
    expect(mapContent).toContain('const functionMap =');
    expect(enumsContent).toContain("export enum Http");
    expect(enumsContent).toContain("Get = 'Http.Get'");
    expect(enumsContent).toContain("Post = 'Http.Post'");
  });
});


