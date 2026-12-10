export const verificationDefaults = {
  reviewedBy: 'DIAGRAM-FOLLOW-UP.md and source-aligned documentation review',
  lastVerified: '2026-07-25',
  sourceVersion:
    'hosanna-ui@c3f1dcaf6a; hosanna-ui/packages/tools@93c5440d183381bf275c2778047c7aab49b6165a; hosanna-ui-samples@56bfc411ea; hosanna-transpiler@619d24f6d7; hosanna-ui/extensions/browser@93c5440d183381bf275c2778047c7aab49b6165a',
};

export function diagram(spec) {
  return {
    category: 'architecture',
    ...verificationDefaults,
    ...spec,
  };
}
