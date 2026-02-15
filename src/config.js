const path = require('path');

const WORKSPACE = path.resolve(__dirname, '..');

module.exports = {
  TARGET_ROLES: ['Data Analyst', 'Performance Marketing Manager'],
  LOCATION: 'London',

  PATHS: {
    uploads: path.join(WORKSPACE, 'uploads'),
    outputs: path.join(WORKSPACE, 'outputs'),
    cache: '/tmp/job-matcher-cache',
  },

  MATCHING: {
    topResults: 20,
    minScore: 30,
    weights: {
      title: 30,
      skills: 35,
      description: 20,
      location: 10,
      recency: 5,
    },
  },

  SKILLS_DICTIONARY: [
    // Data / Analytics
    'python', 'sql', 'r', 'excel', 'tableau', 'power bi', 'looker',
    'google analytics', 'ga4', 'adobe analytics', 'mixpanel', 'amplitude',
    'data visualization', 'data analysis', 'data modelling', 'data warehousing',
    'etl', 'pandas', 'numpy', 'scipy', 'matplotlib', 'seaborn',
    'jupyter', 'databricks', 'snowflake', 'bigquery', 'redshift',
    'dbt', 'airflow', 'spark', 'hadoop', 'kafka',
    'statistics', 'regression', 'hypothesis testing', 'a/b testing',
    'machine learning', 'deep learning', 'nlp', 'tensorflow', 'pytorch',
    'scikit-learn', 'predictive modelling', 'forecasting',

    // Marketing
    'google ads', 'facebook ads', 'meta ads', 'tiktok ads', 'linkedin ads',
    'ppc', 'sem', 'seo', 'cpc', 'cpa', 'cpm', 'roas', 'roi',
    'campaign management', 'performance marketing', 'digital marketing',
    'programmatic', 'display advertising', 'paid social', 'paid search',
    'conversion rate optimization', 'cro', 'landing page optimization',
    'marketing automation', 'hubspot', 'marketo', 'salesforce',
    'email marketing', 'mailchimp', 'klaviyo', 'braze',
    'social media marketing', 'content marketing', 'affiliate marketing',
    'google tag manager', 'gtm', 'google search console',
    'facebook pixel', 'attribution modelling', 'media buying',
    'budget management', 'bid management', 'audience targeting',
    'retargeting', 'remarketing', 'dv360', 'sa360', 'the trade desk',

    // BI / Reporting
    'reporting', 'dashboards', 'kpi', 'metrics', 'insights',
    'business intelligence', 'bi', 'data storytelling',

    // Tools / Tech
    'javascript', 'html', 'css', 'react', 'node.js',
    'aws', 'gcp', 'azure', 'docker', 'kubernetes',
    'git', 'github', 'jira', 'confluence', 'slack',
    'api', 'rest', 'graphql', 'json', 'xml',

    // Database
    'mysql', 'postgresql', 'mongodb', 'redis', 'elasticsearch',
    'oracle', 'sql server', 'sqlite',

    // Soft skills / methodologies
    'agile', 'scrum', 'kanban', 'project management',
    'stakeholder management', 'cross-functional', 'presentation',
    'communication', 'problem solving', 'critical thinking',
    'leadership', 'mentoring', 'team management',
  ],

  TITLE_SYNONYMS: {
    'data analyst': [
      'data analyst', 'analytics analyst', 'business analyst',
      'bi analyst', 'business intelligence analyst', 'insight analyst',
      'reporting analyst', 'data analytics', 'junior data analyst',
      'senior data analyst', 'lead data analyst', 'principal data analyst',
    ],
    'performance marketing manager': [
      'performance marketing manager', 'performance marketing',
      'digital marketing manager', 'paid media manager',
      'growth marketing manager', 'acquisition marketing manager',
      'paid search manager', 'ppc manager', 'sem manager',
      'marketing manager', 'digital acquisition manager',
      'performance media manager', 'paid social manager',
    ],
  },
};
