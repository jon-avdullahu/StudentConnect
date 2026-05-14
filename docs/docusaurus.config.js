// @ts-check
import {themes as prismThemes} from 'prism-react-renderer';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'StudentConnect Docs',
  tagline: 'Developer documentation for StudentConnect',
  favicon: 'img/favicon.ico',

  future: {
    v4: true,
  },

  url: 'https://jon-avdullahu.github.io',
  baseUrl: '/StudentConnect/',

  organizationName: 'jon-avdullahu',
  projectName: 'StudentConnect',
  trailingSlash: false,

  onBrokenLinks: 'throw',
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'warn',
    },
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          editUrl: 'https://github.com/jon-avdullahu/StudentConnect/edit/main/docs/',
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      image: 'img/docusaurus-social-card.jpg',
      colorMode: {
        respectPrefersColorScheme: true,
      },
      navbar: {
        title: 'StudentConnect',
        logo: {
          alt: 'StudentConnect Logo',
          src: 'img/logo.svg',
        },
        items: [
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: 'Docs',
          },
          {
            href: 'https://github.com/jon-avdullahu/StudentConnect',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Docs',
            items: [
              { label: 'Project Overview', to: '/docs/project-plan' },
              { label: 'Requirements', to: '/docs/requirements' },
              { label: 'System Design', to: '/docs/architecture-mvc' },
              { label: 'API & Data Design', to: '/docs/backend-implementation' },
              { label: 'Backend Implementation', to: '/docs/backend-code' },
              { label: 'UI / UX', to: '/docs/ui-ux' },
              { label: 'Testing', to: '/docs/testing' },
              { label: 'Deployment', to: '/docs/deployment' },
              { label: 'Repository', to: '/docs/repository' },
            ],
          },
          {
            title: 'More',
            items: [
              {
                label: 'GitHub',
                href: 'https://github.com/jon-avdullahu/StudentConnect',
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} StudentConnect. Built with Docusaurus.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
