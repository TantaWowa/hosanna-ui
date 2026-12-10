import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { createStateMarker, evaluatePerformanceReview, parseStateMarker } =
  require('../../../.github/scripts/performance-review-gate.cjs');
const state = { sha: 'candidate-sha', runId: 123, runUrl: 'https://github.example/run/123', completedAt: '2026-08-21T12:00:00.000Z' };
const timelineEvents = [
  { event: 'review_requested', requested_reviewer: { login: 'selected-reviewer', type: 'User' } },
  { event: 'review_requested', requested_reviewer: { login: 'copilot', type: 'Bot' } },
];

test('round-trips performance review state embedded in a PR comment', () => {
  assert.deepEqual(parseStateMarker(`text\n${createStateMarker(state)}\nmore text`), state);
  assert.equal(parseStateMarker('no state'), undefined);
});

test('accepts an approval from a selected human reviewer after the measured run', () => {
  assert.equal(evaluatePerformanceReview({ state, headSha: state.sha, timelineEvents, reviews: [{
    state: 'APPROVED', commit_id: state.sha, submitted_at: '2026-08-21T12:01:00.000Z', user: { login: 'selected-reviewer' },
  }] }).state, 'success');
});

test('ignores unselected, stale, and premature approvals', () => {
  for (const review of [
    { user: { login: 'someone-else' }, commit_id: state.sha, submitted_at: '2026-08-21T12:01:00.000Z' },
    { user: { login: 'selected-reviewer' }, commit_id: 'old-sha', submitted_at: '2026-08-21T12:01:00.000Z' },
    { user: { login: 'selected-reviewer' }, commit_id: state.sha, submitted_at: '2026-08-21T11:59:00.000Z' },
  ]) assert.equal(evaluatePerformanceReview({ state, headSha: state.sha, timelineEvents, reviews: [{ ...review, state: 'APPROVED' }] }).state, 'pending');
});

test('uses the selected reviewer latest decision', () => {
  const reviews = [
    { state: 'APPROVED', commit_id: state.sha, submitted_at: '2026-08-21T12:01:00.000Z', user: { login: 'selected-reviewer' } },
    { state: 'CHANGES_REQUESTED', commit_id: state.sha, submitted_at: '2026-08-21T12:02:00.000Z', user: { login: 'selected-reviewer' } },
  ];
  assert.equal(evaluatePerformanceReview({ state, headSha: state.sha, timelineEvents, reviews }).state, 'failure');
});

test('requires benchmark state for the current PR revision', () => {
  assert.equal(evaluatePerformanceReview({ state, headSha: 'new-sha', timelineEvents, reviews: [] }).state, 'pending');
});

test('keeps a current nonrequired revision successful after later review events', () => {
  const nonrequiredState = { ...state, required: false };
  for (const reviewState of ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']) {
    const result = evaluatePerformanceReview({
      state: parseStateMarker(createStateMarker(nonrequiredState)),
      headSha: state.sha,
      timelineEvents,
      reviews: [{
        state: reviewState,
        commit_id: state.sha,
        submitted_at: '2026-08-21T12:01:00.000Z',
        user: { login: 'selected-reviewer' },
      }],
    });
    assert.equal(result.state, 'success');
    assert.match(result.description, /not required/);
  }
  assert.equal(evaluatePerformanceReview({
    state: nonrequiredState, headSha: state.sha, timelineEvents: [], reviews: [],
  }).state, 'success');
});

test('does not reuse a previous revision exemption for a new revision', () => {
  const result = evaluatePerformanceReview({
    state: { ...state, required: false }, headSha: 'new-sha', timelineEvents, reviews: [],
  });
  assert.equal(result.state, 'pending');
});

test('requires acknowledgment when the marker explicitly requires review', () => {
  assert.equal(evaluatePerformanceReview({
    state: { ...state, required: true }, headSha: state.sha, timelineEvents, reviews: [],
  }).state, 'pending');
});

test('does not accept a reviewer who was explicitly removed from the PR', () => {
  const events = [
    ...timelineEvents,
    { event: 'review_request_removed', requested_reviewer: { login: 'selected-reviewer', type: 'User' } },
  ];
  const reviews = [{
    state: 'APPROVED', commit_id: state.sha, submitted_at: '2026-08-21T12:01:00.000Z', user: { login: 'selected-reviewer' },
  }];
  assert.equal(evaluatePerformanceReview({ state, headSha: state.sha, timelineEvents: events, reviews }).state, 'pending');
});
