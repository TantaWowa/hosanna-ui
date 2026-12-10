// Dev-only helper to make static runner assets available under baseUrl.

const path = require('path');

function pluginDevSearchIndexProxy(context) {
  return {
    name: 'dev-search-index-proxy',
    configureServer(app) {
      const baseUrl = (context.siteConfig?.baseUrl || '/').replace(/\/+$/, '/');

      // Serve static runner assets under baseUrl during dev
      // e.g. '<baseUrl>/hosanna-runner/*' → files from 'static/hosanna-runner/*'
      try {
        const express = require('express');
        const runnerDir = path.join(process.cwd(), 'static', 'hosanna-runner');
        app.use(`${baseUrl}hosanna-runner`, express.static(runnerDir));

        // Explicitly serve HTML entry points to avoid SPA fallback rewriting to docs homepage
        const sendFile = (p) => (req, res) => res.sendFile(p);
        const wrapperHtml = path.join(runnerDir, 'wrapper.html');
        const docRunnerHtml = path.join(runnerDir, 'doc-runner-index.html');
        app.get(`${baseUrl}hosanna-runner/wrapper.html`, sendFile(wrapperHtml));
        app.get(`${baseUrl}hosanna-runner/doc-runner-index.html`, sendFile(docRunnerHtml));
        app.head(`${baseUrl}hosanna-runner/wrapper.html`, sendFile(wrapperHtml));
        app.head(`${baseUrl}hosanna-runner/doc-runner-index.html`, sendFile(docRunnerHtml));
      } catch {}
    },
  };
}

module.exports = pluginDevSearchIndexProxy;
