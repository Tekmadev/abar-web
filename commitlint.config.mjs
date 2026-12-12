// Conventional commits: feat, fix, chore, docs, test, refactor, ci, build, perf, style, revert.
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
