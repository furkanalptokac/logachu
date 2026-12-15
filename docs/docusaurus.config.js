const { version } = require('../package.json');

/** @type {import('@docusaurus/types').Config} */
module.exports = {
  title: 'Logachu',
  url: 'https://furkanalptokac.github.io',
  baseUrl: '/logachu/',
  trailingSlash: true,
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  presets: [
    [
      'classic',
      {
        docs: {
          path: 'content',
          routeBasePath: '/',
          sidebarPath: require.resolve('./sidebars.js'),
          breadcrumbs: false,
        },
        blog: false,
        pages: false,
        sitemap: false,
      },
    ],
  ],
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        docsDir: 'content',
        docsRouteBasePath: '/',
        indexBlog: false,
        hashed: true,
      },
    ],
  ],
  themeConfig: {
    navbar: {
      title: 'Logachu',
      items: [
        {
          label: 'v' + version,
          type: 'doc',
          docId: 'reference/upgrade',
          position: 'right',
        },
        {
          label: 'npm',
          href: 'https://www.npmjs.com/package/logachu',
          position: 'right',
        },
        {
          label: 'GitHub',
          href: 'https://github.com/furkanalptokac/logachu',
          position: 'right',
        },
      ],
    },
    prism: { additionalLanguages: ['bash'] },
  },
};
