/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
module.exports = {
  docs: [
    'guide/start',
    {
      type: 'category',
      label: 'Guides',
      collapsed: false,
      items: [
        'guide/configuration',
        'guide/outputs',
        'guide/children',
        'guide/metadata',
        'guide/rotation',
        'guide/shutdown',
      ],
    },
    'examples',
    {
      type: 'category',
      label: 'Reference',
      collapsed: false,
      items: ['reference/api', 'reference/options', 'reference/upgrade'],
    },
    'guide/troubleshooting',
  ],
};
