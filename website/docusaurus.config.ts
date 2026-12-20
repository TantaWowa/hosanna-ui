import { themes as prismThemes } from 'prism-react-renderer';
import path from 'path';
import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This is the configuration file for Docusaurus, a static site generator.

const siteUrl = process.env.HOSANNA_DOCS_URL ?? 'https://tantawowa.github.io';
const siteBaseUrl = normalizeBaseUrl(process.env.HOSANNA_DOCS_BASE_URL ?? '/hosanna-ui/');
const solidDocs = '(?:solid(?:-|$)|native-development-roku-solid$)';

const config: Config = {
  title: 'Hosanna UI',
  tagline: 'Make Roku development agent-friendly.',
  favicon: 'img/hosanna-mark.svg',

  // CI supplies the deployed origin and base path from GitHub Pages metadata.
  url: siteUrl,
  baseUrl: siteBaseUrl,

  onBrokenLinks: 'warn',
  onBrokenMarkdownLinks: 'warn',
  trailingSlash: false, // because trailing slashes can break some existing relative links
  titleDelimiter: '·',

  stylesheets: [
    {
      href: 'https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap',
      type: 'text/css',
    },
  ],

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      '@docusaurus/preset-classic',
      {
        docs: {
          path: './docs',
          sidebarPath: './sidebars.ts',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    // Serves hosanna-runner assets under baseUrl during dev
    path.resolve(__dirname, 'plugins/dev-search-index-proxy'),
    // Configures webpack aliases for @hs-src
    path.resolve(__dirname, 'plugins/webpack-aliases'),
    [
      'docusaurus-plugin-search-local',
      {
        // whether to index docs pages
        indexDocs: true,
        // whether to index blog pages
        indexBlog: false,
        // whether to index pages
        indexPages: true,
        // highlight search terms on target page
        highlightSearchTermsOnTargetPage: true,
        // Set hashed to false for better debugging
        hashed: false,
      },
    ],
  ],

  headTags: [
    {
      tagName: 'meta',
      attributes: {
        name: 'algolia-site-verification',
        content: 'B711F9F17EDEB8DD',
      },
    },
  ],

  themeConfig: {
    // Replace with your project's social card
    image: 'img/hosanna-lockup.svg',
    colorMode: {
      defaultMode: 'light',
      disableSwitch: false,
      respectPrefersColorScheme: false,
    },

    navbar: {
      logo: {
        alt: 'HosannaUI docs',
        src: 'img/hosanna-mark.svg',
        href: '/docs/introduction',
        target: '_self',
      },
      style: 'dark',
      items: [
        {
          label: 'Development',
          to: '/docs/introduction',
          activeBaseRegex: `/docs/(?!${solidDocs})`,
          position: 'right',
        },
        {
          label: 'SolidJS on Roku',
          to: '/docs/solid',
          activeBaseRegex: `/docs/${solidDocs}`,
          position: 'right',
        },
        {
          label: 'API Reference',
          href: `${siteBaseUrl}api/modules.html`,
          'data-noBrokenLinkCheck': true,
          target: '_blank',
          position: 'right',
        },
        {
          label: 'Features',
          href: 'https://tantawowa.com/hosanna-ui/features/',
          position: 'right',
        },
        {
          label: 'Talk to us',
          href: 'https://forms.clickup.com/9015673623/f/8cp0grq-5155/14TJNZ518IB9NL30CU',
          position: 'right',
          className: 'navbar-contact-link',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Hosanna UI',
          items: [
            { label: 'Product page', href: 'https://tantawowa.com/hosanna-ui/' },
            { label: 'Features', href: 'https://tantawowa.com/hosanna-ui/features/' },
            {
              label: 'Talk to us',
              href: 'https://forms.clickup.com/9015673623/f/8cp0grq-5155/14TJNZ518IB9NL30CU',
            },
          ],
        },
        {
          title: 'Documentation',
          items: [
            { label: 'Introduction', to: '/docs/introduction' },
            { label: 'Licensing FAQ', to: '/docs/the-basics-pricing-and-licensing' },
            {
              label: 'API Reference',
              href: `${siteBaseUrl}api/modules.html`,
              'data-noBrokenLinkCheck': true,
            },
          ],
        },
      ],
      copyright: `© ${new Date().getFullYear()} TantaWowa Ltd · Hosanna UI 2 · Apache-2.0`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

function normalizeBaseUrl(value: string): string {
  const path = value.trim().replace(/^\/+|\/+$/g, '');
  return path.length > 0 ? `/${path}/` : '/';
}

export default config;
