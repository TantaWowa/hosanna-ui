import * as vscode from 'vscode';
import { expect } from 'vitest';
import { StyleCompletionProvider } from './StyleCompletionProvider';
import { StyleSupport } from './styleSupport';
import { jsonParseCache } from './lib/jsonParseCache';

async function setupStyleSupportWithSampleData() {
	const folder = vscode.workspace.workspaceFolders?.[0]!;
	const styleSupport = new StyleSupport();

	// Write a temporary style JSON under a custom path and point config at it
	const path = `${folder.uri.fsPath}/tmp/style-sample.json`;
	await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
	const jsonContent = Buffer.from(
		JSON.stringify({
			"theme": {
				"colors": { "white": 1 },
				"fonts": { "text-regular-32": 1 }
			},
			"controls": {
				"Label": {
					"default": 1,
					"TwoLabelStyleRig": {
						"Label1": { "normal": {} },
						"Label2": { "normal": {} }
					}
				},
				"Button": { "primary": 1 }
			}
		}),
		'utf8'
	);
	await vscode.workspace.fs.writeFile(path as any, jsonContent);
	vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);

	await styleSupport.initializeStyleMap(folder);
	return styleSupport;
}

describe('StyleCompletionProvider (strict JSON rules)', () => {
    beforeEach(() => {
      // Clear cache before each test
      jsonParseCache.clearAll();
    });

    it('✅ Tilde completions at start of string (top-level segments)', async () => {
		const styleSupport = await setupStyleSupportWithSampleData();
		const provider = new StyleCompletionProvider(styleSupport);

		const doc = await vscode.workspace.openTextDocument({
			language: 'json',
			content: `{
	  "controls": {
		"Button": {
		  "default": {
			"normal": {
			  "color": "~"
			}
		  }
		}
	  }
	}`
		});
		// Pre-warm cache before calling provider
		await jsonParseCache.getOrParseAsync(doc);
		
		const idx = doc.getText().indexOf('~');
		const pos = doc.positionAt(idx + 1); // inside the string value
		const items = (await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any)) as vscode.CompletionItem[];
		expect(Array.isArray(items)).toBe(true);
		const labels = items.map(i => i.label);
        // top-level segments when starting after '~'
        expect(labels).toContain('theme');
        expect(labels).toContain('controls');
	});

  it('✅ $extends completions when value is a string (full paths)', async () => {
		const styleSupport = await setupStyleSupportWithSampleData();
		const provider = new StyleCompletionProvider(styleSupport);

		const doc = await vscode.workspace.openTextDocument({
			language: 'json',
			content: `{
	  "controls": {
		"Label": {
		  "TwoLabelStyleRig": {
			"Label1": { "normal": {} },
			"Label2": {
			  "$extends": ""
			}
		  },
		  "pageHeader": {
			"$extends": ""
		  }
		}
	  }
	}`
		});
		// Pre-warm cache before calling provider
		await jsonParseCache.getOrParseAsync(doc);
		
		const idx = doc.getText().indexOf('"$extends": ""');
		// Place cursor between the empty quotes
		const pos = doc.positionAt(idx + '"$extends": "'.length);
		const items = (await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any)) as vscode.CompletionItem[];
    expect(items.length).toBeGreaterThan(0);
    const labels = items.map(i => i.label);
    // Full path items are present under default provider mode
    expect(labels).toContain('controls.Label.TwoLabelStyleRig.Label1');
    expect(labels).toContain('controls.Label.default');
    expect(labels).toContain('controls.Button.primary');
	});

    it('✅ Partial path filtering after ~ (e.g., ~theme.colors.wh → suggests white segment)', async () => {
		const styleSupport = await setupStyleSupportWithSampleData();
		const provider = new StyleCompletionProvider(styleSupport);

		const doc = await vscode.workspace.openTextDocument({
			language: 'json',
			content: `{
	  "controls": {
		"Button": {
		  "default": {
			"normal": {
			  "color": "~theme.colors.wh"
			}
		  }
		}
	  }
	}`
		});
		// Pre-warm cache before calling provider
		await jsonParseCache.getOrParseAsync(doc);
		
		const idx = doc.getText().indexOf('~theme.colors.wh');
		const pos = doc.positionAt(idx + '~theme.colors.wh'.length); // at end of partial, before closing quote
		const items = (await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any)) as vscode.CompletionItem[];
		const labels = items.map(i => i.label);
        expect(labels).toContain('white');
        expect(labels).not.toContain('text-regular-32');
		const providerA = new StyleCompletionProvider(styleSupport);

		// Mid-string ~ should not trigger
		const docA = await vscode.workspace.openTextDocument({
			language: 'json',
			content: `{
	  "meta": {
		"note": "abc ~theme.colors.",
		"$extends": false
	  }
	}`
		});
		// Pre-warm cache before calling provider
		await jsonParseCache.getOrParseAsync(docA);
		
		const idxA = docA.getText().indexOf('~theme.colors.');
		const posA = docA.positionAt(idxA + '~theme.colors.'.length);
		const itemsA = await provider.provideCompletionItems(docA, posA, {} as any, { triggerKind: 0 } as any);
		expect(itemsA === null || (Array.isArray(itemsA) && (itemsA as vscode.CompletionItem[]).length === 0)).toBe(true);

		// Non-string $extends should not trigger
		const idxB = docA.getText().indexOf('"$extends": false');
		const posB = docA.positionAt(idxB + '"$extends": f'.length); // inside the token, but not a string node
		// Cache already warmed above
		const itemsB = await provider.provideCompletionItems(docA, posB, {} as any, { triggerKind: 0 } as any);
		expect(itemsB === null || (Array.isArray(itemsB) && (itemsB as vscode.CompletionItem[]).length === 0)).toBe(true);
	});
});

describe('StyleCompletionProvider - segment completions', () => {
  beforeEach(() => {
    // Clear cache before each test
    jsonParseCache.clearAll();
  });

  it('offers next segments for ~controls.Button.', async () => {
    const styleSupport = await setupStyleSupportWithSampleData();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'json',
      content: `{
  "styleKey": "~controls.Button."
}`
    });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const idx = doc.getText().indexOf('~controls.Button.');
    const pos = doc.positionAt(idx + '~controls.Button.'.length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    // Button only has 'primary' in sample data
    expect(labels).toContain('primary');
    expect(labels).not.toContain('default');
  });

  it('✅ $extends segment completions after dot (e.g., controls.Label.TwoLabelStyleRig.)', async () => {
    const styleSupport = await setupStyleSupportWithSampleData();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'json',
      content: `{
  "controls": {
    "Label": {
      "TwoLabelStyleRig": {
        "$extends": "controls.Label.TwoLabelStyleRig."
      }
    }
  }
}`
    });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const idx = doc.getText().indexOf('"$extends": "controls.Label.TwoLabelStyleRig.');
    const pos = doc.positionAt(idx + '"$extends": "controls.Label.TwoLabelStyleRig.'.length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 1 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('Label1');
    expect(labels).toContain('Label2');
  });

  it('offers next segments for bare controls.Button.', async () => {
    const styleSupport = await setupStyleSupportWithSampleData();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'json',
      content: `{
  "styleKey": "controls.Button."
}`
    });
    // Pre-warm cache before calling provider
    await jsonParseCache.getOrParseAsync(doc);
    
    const idx = doc.getText().indexOf('controls.Button.');
    const pos = doc.positionAt(idx + 'controls.Button.'.length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('primary');
    expect(labels).not.toContain('default');
  });

  it('offers TS segment completions inside styleKey("controls.Button.")', async () => {
    const styleSupport = await setupStyleSupportWithSampleData();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const x = foo.styleKey("controls.Button.")`
    });
    const idx = doc.getText().indexOf('controls.Button.');
    const pos = doc.positionAt(idx + 'controls.Button.'.length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('primary');
    expect(labels).not.toContain('default');
  });
});

describe('StyleCompletionProvider - translate(...) completions', () => {
  async function setupTranslationStyleSupport() {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const path = `${folder.uri.fsPath}/tmp/style-sample.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    const jsonContent = Buffer.from(
      JSON.stringify({
        "translations": {
          "en": {
            "app": {
              "home": {
                "title": "Hello"
              }
            },
            "programSummary": {
              "watchNow": {
                "video": "Watch Video",
                "audio": "Listen"
              }
            }
          }
        }
      }),
      'utf8'
    );
    await vscode.workspace.fs.writeFile(path as any, jsonContent);
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);

    await styleSupport.initializeStyleMap(folder);
    return styleSupport;
  }

  it('offers translation segments inside translate("app.home.")', async () => {
    const styleSupport = await setupTranslationStyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const t = this.translate('app.home.')`
    });
    const quoted = "'app.home.'";
    const idx = doc.getText().indexOf(quoted);
    const pos = doc.positionAt(idx + quoted.length - 1); // inside quotes, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('title');
  });

  it('offers translation segments for appConfig.translate("{{locale.app.home.")', async () => {
    const styleSupport = await setupTranslationStyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const t = this.appConfig.translate('{{locale.app.home.')`
    });
    const quoted = "'{{locale.app.home.'";
    const idx = doc.getText().indexOf(quoted);
    const pos = doc.positionAt(idx + quoted.length - 1); // inside quotes, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('title');
  });

  it('offers translation segments for appConfig.translate("{{app.home.")', async () => {
    const styleSupport = await setupTranslationStyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const t = appConfig.translate('{{app.home.')`
    });
    const quoted = "'{{app.home.'";
    const idx = doc.getText().indexOf(quoted);
    const pos = doc.positionAt(idx + quoted.length - 1); // inside quotes, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('title');
  });

  it('offers translation segments for template literal translate(`{{locale.programSummary.watchNow.${var}}`)', async () => {
    const styleSupport = await setupTranslationStyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const t = this.translate(\`{{locale.programSummary.watchNow.\${medium}}\`)`
    });
    const templateStart = '`{{locale.programSummary.watchNow.';
    const idx = doc.getText().indexOf(templateStart);
    const pos = doc.positionAt(idx + templateStart.length); // inside template literal, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('video');
    expect(labels).toContain('audio');
  });

  it('offers translation segments for template literal appConfig.translate(`{{programSummary.watchNow.${var}}`)', async () => {
    const styleSupport = await setupTranslationStyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const t = this.appConfig.translate(\`{{programSummary.watchNow.\${medium}}\`)`
    });
    const templateStart = '`{{programSummary.watchNow.';
    const idx = doc.getText().indexOf(templateStart);
    const pos = doc.positionAt(idx + templateStart.length); // inside template literal, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('video');
    expect(labels).toContain('audio');
  });

  it('offers config segments for appConfig.get("home.settings.")', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();
    const path = `${folder.uri.fsPath}/tmp/config-sample.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    const jsonContent = Buffer.from(
      JSON.stringify({
        "home": {
          "settings": {
            "title": "Settings",
            "subtitle": "Configure"
          }
        },
        "theme": {
          "colors": { "white": "#ffffff" }
        }
      }),
      'utf8'
    );
    await vscode.workspace.fs.writeFile(path as any, jsonContent);
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);
    await styleSupport.initializeStyleMap(folder);
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const c = this.appConfig.get<string>('home.settings.')`
    });
    const quoted = "'home.settings.'";
    const idx = doc.getText().indexOf(quoted);
    const pos = doc.positionAt(idx + quoted.length - 1); // inside quotes, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('title');
    expect(labels).toContain('subtitle');
  });

  it('offers config segments for appConfig.get("home.")', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();
    const path = `${folder.uri.fsPath}/tmp/config-sample.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    const jsonContent = Buffer.from(
      JSON.stringify({
        "home": {
          "settings": {
            "title": "Settings"
          }
        },
        "theme": {
          "colors": { "white": "#ffffff" }
        }
      }),
      'utf8'
    );
    await vscode.workspace.fs.writeFile(path as any, jsonContent);
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);
    await styleSupport.initializeStyleMap(folder);
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const d = this.appConfig.get('home.')`
    });
    const quoted = "'home.'";
    const idx = doc.getText().indexOf(quoted);
    const pos = doc.positionAt(idx + quoted.length - 1); // inside quotes, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('settings');
  });

  it('offers translation segments for appConfig.get("locale.common.")', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();
    const path = `${folder.uri.fsPath}/tmp/config-locale.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    const jsonContent = Buffer.from(
      JSON.stringify({
        "translations": {
          "en": {
            "common": {
              "languageComboBoxItems": [
                { "value": "en", "label": "English" }
              ],
              "languageComboBoxItems_iso": [
                { "value": "en-US", "label": "English" }
              ]
            }
          }
        }
      }),
      'utf8'
    );
    await vscode.workspace.fs.writeFile(path as any, jsonContent);
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);
    await styleSupport.initializeStyleMap(folder);
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const items = appConfig.get<IComboBoxItem[]>('locale.common.')`
    });
    const quoted = "'locale.common.'";
    const idx = doc.getText().indexOf(quoted);
    const pos = doc.positionAt(idx + quoted.length - 1); // inside quotes, after last dot
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('languageComboBoxItems');
    expect(labels).toContain('languageComboBoxItems_iso');
  });
});

describe('Asset path completions', () => {
  it('offers folder/file suggestions for pkg:/assets prefix in TS', async () => {
    const folder = (vscode.workspace.workspaceFolders as any)[0];
    // Create a fake assets tree
    const dir = `${folder.uri.fsPath}/assets/images` as any;
    await (vscode.workspace.fs as any).createDirectory(dir);
    await (vscode.workspace.fs as any).writeFile(`${folder.uri.fsPath}/assets/logo.png` as any, Buffer.from('x'));
    await (vscode.workspace.fs as any).writeFile(`${folder.uri.fsPath}/assets/images/icon.png` as any, Buffer.from('x'));

    const styleSupport = new StyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `const p = 'pkg:/assets/'`
    });
    const idx = doc.getText().indexOf("'pkg:/assets/'");
    // place cursor inside string, just after trailing slash (before closing quote)
    const pos = doc.positionAt(idx + "'pkg:/assets/".length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('images/');
    expect(labels).toContain('logo.png');
  });

  it('does NOT offer suggestions unless prefix is pkg:/assets/', async () => {
    const folder = (vscode.workspace.workspaceFolders as any)[0];
    await (vscode.workspace.fs as any).createDirectory(`${folder.uri.fsPath}/assets` as any);

    const styleSupport = new StyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    // Bare assets/ should NOT trigger
    const doc1 = await vscode.workspace.openTextDocument({ language: 'typescript', content: `const p = 'assets/'` });
    const idx1 = doc1.getText().indexOf("'assets/'");
    const pos1 = doc1.positionAt(idx1 + "'assets/".length);
    const items1 = await provider.provideCompletionItems(doc1, pos1, {} as any, { triggerKind: 0 } as any);
    expect(items1 === null || (Array.isArray(items1) && (items1 as vscode.CompletionItem[]).length === 0)).toBe(true);

    // pkg:/ but not assets should NOT trigger
    const doc2 = await vscode.workspace.openTextDocument({ language: 'typescript', content: `const p = 'pkg:/foo/'` });
    const idx2 = doc2.getText().indexOf("'pkg:/foo/'");
    const pos2 = doc2.positionAt(idx2 + "'pkg:/foo/".length);
    const items2 = await provider.provideCompletionItems(doc2, pos2, {} as any, { triggerKind: 0 } as any);
    expect(items2 === null || (Array.isArray(items2) && (items2 as vscode.CompletionItem[]).length === 0)).toBe(true);
  });

  it('folder suggestions insert without trailing slash; user types "/" to retrigger', async () => {
    const folder = (vscode.workspace.workspaceFolders as any)[0];
    const dir = `${folder.uri.fsPath}/assets/images` as any;
    await (vscode.workspace.fs as any).createDirectory(dir);
    await (vscode.workspace.fs as any).writeFile(`${folder.uri.fsPath}/assets/images/icon.png` as any, Buffer.from('x'));

    const styleSupport = new StyleSupport();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({ language: 'typescript', content: `const p = 'pkg:/assets/'` });
    const idx = doc.getText().indexOf("'pkg:/assets/'");
    const pos = doc.positionAt(idx + "'pkg:/assets/".length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const imagesItem = items.find(i => i.label === 'images/');
    expect(imagesItem).toBeTruthy();
    // Insert text for folder should NOT include trailing slash
    expect((imagesItem!.insertText as any).value).toBe('images');

    // Simulate user adding a slash after insertion → retrigger inside images/
    const docInside = await vscode.workspace.openTextDocument({ language: 'typescript', content: `const p = 'pkg:/assets/images/'` });
    const idxIn = docInside.getText().indexOf("'pkg:/assets/images/'");
    const posIn = docInside.positionAt(idxIn + "'pkg:/assets/images/".length);
    const itemsInside = await provider.provideCompletionItems(docInside, posIn, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labelsInside = itemsInside?.map(i => i.label) ?? [];
    expect(labelsInside).toContain('icon.png');
  });
});

describe('StyleCompletionProvider - expression completions (ternary, ||, ??)', () => {
  async function setupStyleSupportForExpressions() {
    const folder = vscode.workspace.workspaceFolders?.[0]!;
    const styleSupport = new StyleSupport();

    const path = `${folder.uri.fsPath}/tmp/style-sample.json`;
    await vscode.workspace.fs.createDirectory(`${folder.uri.fsPath}/tmp` as any);
    const jsonContent = Buffer.from(
      JSON.stringify({
        "controls": {
          "Label": {
            "checkbox": {},
            "checkbox2": {},
            "default": {}
          }
        }
      }),
      'utf8'
    );
    await vscode.workspace.fs.writeFile(path as any, jsonContent);
    vscode.workspace.getConfiguration('vsc-hosanna-ui').update('jsonFilePath', path);

    await styleSupport.initializeStyleMap(folder);
    return styleSupport;
  }

  it('offers completions in ternary expression - first branch', async () => {
    const styleSupport = await setupStyleSupportForExpressions();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.check' : 'controls.Label.checkbox',`
    });
    const idx = doc.getText().indexOf("'controls.Label.check'");
    const pos = doc.positionAt(idx + "'controls.Label.check".length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('checkbox');
    expect(labels).toContain('checkbox2');
  });

  it('offers completions in ternary expression - second branch', async () => {
    const styleSupport = await setupStyleSupportForExpressions();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `labelStyleKey: this.autoOpenLastScreen ? 'controls.Label.checkbox2' : 'controls.Label.check',`
    });
    const idx = doc.getText().indexOf("'controls.Label.check'");
    const pos = doc.positionAt(idx + "'controls.Label.check".length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('checkbox');
    expect(labels).toContain('checkbox2');
  });

  it('offers completions in logical OR expression', async () => {
    const styleSupport = await setupStyleSupportForExpressions();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `labelStyleKey: someValue || 'controls.Label.check',`
    });
    const idx = doc.getText().indexOf("'controls.Label.check'");
    const pos = doc.positionAt(idx + "'controls.Label.check".length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('checkbox');
    expect(labels).toContain('checkbox2');
  });

  it('offers completions in nullish coalescing expression', async () => {
    const styleSupport = await setupStyleSupportForExpressions();
    const provider = new StyleCompletionProvider(styleSupport);

    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: `labelStyleKey: someValue ?? 'controls.Label.check',`
    });
    const idx = doc.getText().indexOf("'controls.Label.check'");
    const pos = doc.positionAt(idx + "'controls.Label.check".length);
    const items = await provider.provideCompletionItems(doc, pos, {} as any, { triggerKind: 0 } as any) as vscode.CompletionItem[];
    const labels = items.map(i => i.label);
    expect(labels).toContain('checkbox');
    expect(labels).toContain('checkbox2');
  });
});


