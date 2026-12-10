import {diagram} from './helpers.mjs';

const constraintsDoc = 'docs/appconfig-and-styles/fragment-constraint-catalog.md';
const constraintSources = [
  constraintsDoc,
  '../hosanna-ui/src/hosanna-ui/lib/FragmentComputed.ts',
  '../hosanna-ui/src/hosanna-ui/lib/fragment-constraint-benchmark-fixtures.ts',
];

function constraint({
  id,
  output,
  title,
  description,
  operation,
  formula,
  resultLabel,
  notes,
}) {
  return diagram({
    id,
    output: `constraint-examples/${output}`,
    title,
    description,
    category: 'fragment constraints',
    renderer: 'constraint',
    docs: [constraintsDoc],
    sources: constraintSources,
    operation,
    formula,
    resultLabel,
    notes,
  });
}

export const constraintDiagrams = [
  constraint({
    id: 'constraint-pin',
    output: 'pin',
    title: 'Pin a result to a target edge',
    description:
      'The pin operation places a result edge against the matching target edge, then applies the declared offset without changing result size.',
    operation: 'pin',
    formula: 'result.edge = target.edge + offset',
    notes: [
      {
        text: 'Pin changes position on the selected axis. Width and height continue to come from the fragment or another constraint.',
      },
    ],
  }),
  constraint({
    id: 'constraint-fill-x',
    output: 'fill-x',
    title: 'Fill the target width',
    description:
      'FillX places the result between the target left and right edges while retaining independently resolved vertical geometry.',
    operation: 'fill-x',
    formula: 'x = target.left + insetStart · width = target.width - insetStart - insetEnd',
    notes: [
      {
        text: 'Horizontal fill does not imply vertical fill; height and Y position remain separate constraints or static values.',
      },
    ],
  }),
  constraint({
    id: 'constraint-fill-y',
    output: 'fill-y',
    title: 'Fill the target height',
    description:
      'FillY places the result between the target top and bottom edges while retaining independently resolved horizontal geometry.',
    operation: 'fill-y',
    formula: 'y = target.top + insetTop · height = target.height - insetTop - insetBottom',
    notes: [
      {
        text: 'Vertical fill does not imply horizontal fill; width and X position remain separate constraints or static values.',
      },
    ],
  }),
  constraint({
    id: 'constraint-inset',
    output: 'inset',
    title: 'Inset a result inside a target frame',
    description:
      'Inset derives all four result edges from the target frame using the declared top, right, bottom, and left distances.',
    operation: 'inset',
    formula: 'result.frame = target.frame - { top, right, bottom, left }',
  }),
  constraint({
    id: 'constraint-match-size',
    output: 'match-size',
    title: 'Match a source size',
    description:
      'MatchSize copies the source width and height to the result without copying the source position.',
    operation: 'match-size',
    formula: 'result.width = source.width · result.height = source.height',
    resultLabel: 'Result with copied size',
    notes: [
      {
        text: 'Position remains independent. Combine MatchSize with pin or another positional constraint when both size and placement are required.',
      },
    ],
  }),
  constraint({
    id: 'constraint-match-frame',
    output: 'match-frame',
    title: 'Match a source frame',
    description:
      'MatchFrame copies the source position and size so the result occupies the same frame within the host coordinate space.',
    operation: 'match-frame',
    formula: 'result.{ x, y, width, height } = source.{ x, y, width, height }',
    resultLabel: 'Result with copied frame',
  }),
  constraint({
    id: 'constraint-aspect-ratio',
    output: 'aspect-ratio',
    title: 'Preserve an aspect ratio',
    description:
      'AspectRatio derives one dimension from the other and the declared ratio, preserving the requested shape as the target changes.',
    operation: 'aspect-ratio',
    formula: 'height = width / ratio  ·  or  ·  width = height × ratio',
    notes: [
      {
        role: 'warning',
        text: 'The driving dimension must already resolve. Constraint priority determines which value wins when several rules can set the same field.',
      },
    ],
  }),
];
