export const publicFrameworkRevision = 'f3fff8cdef6778e018c1231bce9926ceb0aac412';

export const verificationDefaults = {
  reviewedBy: 'DIAGRAM-FOLLOW-UP.md and source-aligned documentation review',
  lastVerified: '2026-07-25',
  sourceVersion:
    `hosanna-ui@${publicFrameworkRevision}; hosanna-ui/packages/tools@${publicFrameworkRevision}; hosanna-ui-samples@56bfc411ea; hosanna-transpiler@619d24f6d7; hosanna-ui/extensions/browser@${publicFrameworkRevision}`,
};

export function diagram(spec) {
  return {
    category: 'architecture',
    ...verificationDefaults,
    ...spec,
  };
}
