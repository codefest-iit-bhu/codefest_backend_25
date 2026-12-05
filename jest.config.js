// 5th dec: Discover all test suites and execute the project's native ES modules.
export default {
  testMatch: ["**/tests/**/*.test.js"],
  transform: {},
  setupFiles: ["<rootDir>/tests/environment.js"],
};
