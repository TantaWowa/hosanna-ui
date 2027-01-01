import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  docs: {
    'The Basics': [
      'introduction',
      'the-basics-comparison-to-roku-sdk',
      'the-basics-hosanna-audience',
      'the-basics-core-components-and-native-components',
      'the-basics-hosanna-fundamentals', // copy react-fundamentals - be sure to mention shared objects in here
      'the-basics-handling-text-input',
      'the-basics-using-a-scrollview',
      'the-basics-using-a-repeater',
      'the-basics-troubleshooting',
      'the-basics-platformspecific-code',
      'the-basics-pricing-and-licensing',
      'the-basics-more-resources',
    ],
    'Environment setup': [
      'environment-setup-getting-started',
      'environment-setup-setup',
      'environment-setup-building-for-roku',
      'environment-setup-building-for-web',
      'environment-setup-transpiler-license-and-tool-setup',
    ],
    'Roku development': [
      'platforms/platforms-overview',
      'platforms/platforms-roku-simulator-runtime',
      'platforms/platforms-scenegraph-coverage',
      'platforms/platforms-contribute-scenegraph',
      'platforms/platforms-roku',
      'platforms/platforms-web',
    ],
    Workflow: [
      'workflow-running-on-device',
      'workflow-white-label-apps',
      'workflow-fast-refresh',
      'workflow-using-native-libraries',
      'workflow-upgrading-to-new-versions', //ruslan to write
      'workflow-sdk-source-distribution',
    ],
    'UI and Interaction': [
      {
        type: 'category',
        label: 'Styles and AppConfig',
        collapsible: true,
        link: { type: 'doc', id: 'ui-and-interaction-style' },
        items: [
          'appconfig-and-styles/appconfig-styles-syntax',
          'appconfig-and-styles/appconfig-styles-fragments',
          'appconfig-and-styles/appconfig-styles-fragment-constraints',
          'appconfig-and-styles/appconfig-styles-fragment-computed-values',
          'appconfig-and-styles/appconfig-styles-cells',
          'appconfig-and-styles/appconfig-styles-rows',
          'ui-and-interaction-fonts',
          'appconfig-and-styles/appconfig-styles-translations',
          'appconfig-and-styles/appconfig-styles-node-pool-defaults',
        ],
      },
      'ui-and-interaction-primitives', //Label, rectangle, Images, MaskImage,
      'ui-and-interaction-layout-with-groups', //describe Group, HGroup, VGroup, GridGroup
      'ui-and-interaction-safe-areas',
      'ui-and-interaction-tv-video-and-captions',
      {
        type: 'category',
        label: 'Controls',
        collapsible: true,
        link: { type: 'doc', id: 'controls/controls-overview' },
        items: [
          'controls/controls-button',
          'controls/controls-button-group',
          'controls/controls-checkbox',
          'controls/controls-combobox',
          'controls/controls-combobox-button',
          'controls/controls-combobox-card',
          'controls/controls-fragmentview',
          'controls/controls-labellist',
          'controls/controls-minikeyboard',
          'controls/controls-native-voice-text-editbox',
          'controls/controls-pinpad',
          'controls/controls-popup',
          'controls/controls-scrollcontainer',
          'controls/controls-scrollview',
          'controls/controls-tabselector',
          'controls/controls-tag',
          'controls/controls-texteditbox',
          'controls/controls-textinput',
          'controls/controls-voice-text-button',
        ],
      },

      // =======section grouped in original ===========
      'ui-and-interaction-handling-remote-control',
      'web-expression-dpi-touch-input',
      'ui-and-interaction-focus-management',
      'ui-and-interaction-navigating-between-screens', //tabcontroller, navcontroller
      'ui-and-interaction-animations',
      'ui-and-interaction-keyboard', //different keyboard types
      'ui-and-interaction-handling-native-controls', //channel store, video player
      'ui-and-interaction-other-dialogues', //show dialog, keyboard dialog
      'ui-and-interaction-networking',
      'ui-and-interaction-background-commands', //i.e tasks
      'ui-and-interaction-observableObjects',
      'ui-and-interaction-injection',
      'ui-and-interaction-notifications',
      'ui-and-interaction-action-manager',
      'ui-and-interaction-inclusion',
    ],
    Debugging: [
      'debugging-basics',
      'debugging-hosanna-dev-tools',
      'debugging-remote-debugger-architecture',
      'debugging-remote-control-and-simulator',
      'debugging-remote-logging-and-recorders',
      'debugging-roku-apps',
    ],
    Deployment: [
      'deployment-packaging',
      'deployment-versioning',
      'deployment-ci-integration',
    ],
    Testing: [
      'testing-unit-testing',
      'testing-integration-testing',
      {
        type: 'category',
        label: 'Regression Testing',
        collapsible: true,
        link: { type: 'doc', id: 'testing/regression-testing/testing-regression-overview' },
        items: [
          'testing/regression-testing/testing-regression-setup',
          'testing/regression-testing/testing-regression-writing-and-running',
          'testing/regression-testing/testing-regression-architecture',
          'testing/regression-testing/testing-regression-reports-and-failures',
          'testing/regression-testing/testing-regression-images',
          'testing/regression-testing/testing-regression-video',
          'testing/regression-testing/testing-regression-devices-and-input',
          'testing/regression-testing/testing-regression-ci',
          'testing/regression-testing/testing-regression-troubleshooting',
        ],
      },
    ],
    Performance: ['performance-overview', 'performance-optimizing-lists', 'performance-optimizing-memory'],
    'Javascript Runtime': [
      'javascript-runtime-implementation',
      'javascript-runtime-limitations',
      'javascript-runtime-build-config',
      'javascript-runtime-device-and-resolution',
    ],
    'Native Development': [
      'native-development-roku',
    ],
    Tools: [
      'tools-vs-code-extension',
      'tools-transpiler',
      'tools-hosanna-tools',
      'tools-app-artwork',
      'tools-hst-command-reference',
      'tools-roku-stack-source-maps',
      'tools-linter-and-diagnostics',
      'tools-mcp-debugger-overview',
      'tools-mcp-debugger-agent-workflows',
      'tools-mcp-debugger-tool-reference',
    ],
    References: ['references-api-docs', 'references-npm'],
    Thanks: ['thanks-and-notices', 'thanks-contact-us'],
  },
};

export default sidebars;
