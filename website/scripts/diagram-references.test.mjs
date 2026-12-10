import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decodeHtmlEntitiesOnce,
  hasResidualHtmlEntityText,
  scanDiagramReferences,
} from './diagram-references.mjs';

test('scans inline, reference-style, and static MDX diagram images', () => {
  const source = String.raw`
![Inline architecture](/img/diagrams/inline-flow.svg?download=1 "diagram:inline-flow")
![Referenced architecture][architecture]
![Collapsed architecture][]
![Shortcut architecture]
![Multiline inline architecture](
  /img/diagrams/multiline-inline.svg?raw
  "diagram:multiline-inline"
)
![Multiline reference architecture][multiline-reference]

[architecture]: /img/diagrams/reference-flow.svg#overview "diagram:reference-flow"
[collapsed architecture]: </img/diagrams/collapsed-flow.svg>
  "diagram:collapsed-flow"
[shortcut architecture]: /img/diagrams/shortcut-flow.svg "diagram:shortcut-flow"
[multiline-reference]:
  /img/diagrams/multiline-reference.svg#overview
  "diagram:multiline-reference"

<img
  title={'diagram:mdx-flow'}
  alt="MDX architecture"
  src={"/img/diagrams/mdx-flow.svg?raw#overview"}
/>
`;

  assert.deepEqual(
    scanDiagramReferences(source).map(({alt, kind, output, title}) => ({
      alt,
      kind,
      output,
      title,
    })),
    [
      {
        alt: 'Inline architecture',
        kind: 'markdown',
        output: 'inline-flow',
        title: 'diagram:inline-flow',
      },
      {
        alt: 'Referenced architecture',
        kind: 'markdown',
        output: 'reference-flow',
        title: 'diagram:reference-flow',
      },
      {
        alt: 'Collapsed architecture',
        kind: 'markdown',
        output: 'collapsed-flow',
        title: 'diagram:collapsed-flow',
      },
      {
        alt: 'Shortcut architecture',
        kind: 'markdown',
        output: 'shortcut-flow',
        title: 'diagram:shortcut-flow',
      },
      {
        alt: 'Multiline inline architecture',
        kind: 'markdown',
        output: 'multiline-inline',
        title: 'diagram:multiline-inline',
      },
      {
        alt: 'Multiline reference architecture',
        kind: 'markdown',
        output: 'multiline-reference',
        title: 'diagram:multiline-reference',
      },
      {
        alt: 'MDX architecture',
        kind: 'mdx',
        output: 'mdx-flow',
        title: 'diagram:mdx-flow',
      },
    ],
  );
});

test('ignores image syntax in code and comments', () => {
  const source = `
\\![Escaped](/img/diagrams/escaped.svg "diagram:escaped")

\`![Inline code](/img/diagrams/inline-code.svg "diagram:inline-code")\`
\`<!-- ![Inline comment example](/img/diagrams/inline-comment.svg) -->\`

~~~md
![Fenced](/img/diagrams/fenced.svg "diagram:fenced")
<img src="/img/diagrams/fenced-mdx.svg" alt="Fenced MDX" />
<!-- an intentionally unfinished example
~~~

<!-- ![Commented](/img/diagrams/commented.svg "diagram:commented") -->
<!-- an unmatched \` in a comment -->
{/* <img src="/img/diagrams/jsx-comment.svg" alt="JSX comment" /> */}
<pre><img src="/img/diagrams/pre.svg" alt="HTML example" /></pre>

![Rendered](/img/diagrams/rendered.svg "diagram:rendered")
`;

  assert.deepEqual(
    scanDiagramReferences(source).map(({output}) => output),
    ['rendered'],
  );
});

test('reports source line and leaves a missing marker visible to validation', () => {
  const references = scanDiagramReferences(`
Intro

<img alt="" src="/img/diagrams/unmarked.svg#details" />
`);

  assert.equal(references.length, 1);
  assert.equal(references[0].line, 4);
  assert.equal(references[0].alt, '');
  assert.equal(references[0].title, '');
  assert.equal(references[0].output, 'unmarked');
});

test('decodes normal HTML escaping once and detects residual entity text', () => {
  assert.equal(decodeHtmlEntitiesOnce('View&#x27;s state'), "View's state");
  assert.equal(decodeHtmlEntitiesOnce('View&amp;#39;s state'), 'View&#39;s state');
  assert.equal(hasResidualHtmlEntityText('View&#x27;s state'), false);
  assert.equal(hasResidualHtmlEntityText('View&amp;#39;s state'), true);
  assert.equal(hasResidualHtmlEntityText('Fish &amp; chips'), false);
  assert.equal(hasResidualHtmlEntityText('Copyright &amp;copy;'), true);
});
