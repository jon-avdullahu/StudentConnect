// @ts-check

/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
const sidebars = {
  tutorialSidebar: [
    'project-plan',
    'requirements',
    {
      type: 'category',
      label: 'System Design',
      collapsed: false,
      items: [
        'architecture-mvc',
        'backend-implementation',
        'backend-code',
        'frontend-product',
        'security',
      ],
    },
    'ui-ux',
    {
      type: 'category',
      label: 'Testing',
      collapsed: false,
      items: [
        'testing',
        'e2e-walkthrough',
      ],
    },
    'deployment',
    'repository',
  ],
};

export default sidebars;
