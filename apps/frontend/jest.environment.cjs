const { TestEnvironment } = require('jest-environment-jsdom');

module.exports = class extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    // jsdom provides the DOM; Node provides the Fetch API and encoding primitives.
    for (const key of ['fetch', 'Request', 'Response', 'Headers', 'TextEncoder', 'TextDecoder']) {
      this.global[key] = globalThis[key];
    }
  }
};
