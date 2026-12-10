'use strict';

const STATE_PREFIX = '<!-- hosanna-performance-review-state:';
const STATE_SUFFIX = ' -->';

function createStateMarker(state) {
  return `${STATE_PREFIX}${JSON.stringify(state)}${STATE_SUFFIX}`;
}

function parseStateMarker(body = '') {
  const start = body.indexOf(STATE_PREFIX);
  if (start < 0) return undefined;
  const jsonStart = start + STATE_PREFIX.length;
  const end = body.indexOf(STATE_SUFFIX, jsonStart);
  if (end < 0) return undefined;
  try {
    return JSON.parse(body.slice(jsonStart, end));
  } catch {
    return undefined;
  }
}

function selectedHumanReviewers(timelineEvents) {
  const selected = new Set();
  for (const event of timelineEvents) {
    const reviewer = event.requested_reviewer;
    if (reviewer?.type !== 'User' || !reviewer.login) continue;
    const login = reviewer.login.toLowerCase();
    if (event.event === 'review_requested') selected.add(login);
    if (event.event === 'review_request_removed') selected.delete(login);
  }
  return selected;
}

function evaluatePerformanceReview({ state, headSha, timelineEvents, reviews }) {
  if (!state || state.sha !== headSha) {
    return { state: 'pending', description: 'Awaiting performance results for the current revision' };
  }
  if (state.required === false) {
    return { state: 'success', description: 'Full performance review is not required for these changes' };
  }

  const selected = selectedHumanReviewers(timelineEvents);
  const completedAt = Date.parse(state.completedAt);
  const latestByReviewer = new Map();
  for (const review of reviews) {
    const login = review.user?.login?.toLowerCase();
    const submittedAt = Date.parse(review.submitted_at);
    if (!login || !selected.has(login) || review.commit_id !== headSha ||
        !Number.isFinite(submittedAt) || submittedAt < completedAt) continue;
    const previous = latestByReviewer.get(login);
    if (!previous || Date.parse(previous.submitted_at) < submittedAt) latestByReviewer.set(login, review);
  }

  const latestReviews = [...latestByReviewer.values()];
  const approval = latestReviews.find(review => review.state === 'APPROVED');
  if (approval) return {
    state: 'success',
    description: `Performance results approved by ${approval.user.login}`,
    reviewer: approval.user.login,
  };
  const rejection = latestReviews.find(review => review.state === 'CHANGES_REQUESTED');
  if (rejection) return {
    state: 'failure',
    description: `Performance results rejected by ${rejection.user.login}`,
    reviewer: rejection.user.login,
  };
  return {
    state: 'pending',
    description: selected.size
      ? 'Awaiting approval from a selected PR reviewer'
      : 'Select a PR reviewer to approve performance results',
  };
}

module.exports = { createStateMarker, evaluatePerformanceReview, parseStateMarker, selectedHumanReviewers };
