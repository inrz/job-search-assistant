const { execSync } = require('child_process');
const fs = require('fs');
const config = require('../config');

async function scrapeIndeed() {
  console.log('[Indeed] Starting scrape...');
  const allJobs = [];

  for (const role of config.TARGET_ROLES) {
    try {
      const jobs = await searchRole(role);
      allJobs.push(...jobs);
      console.log(`[Indeed] Found ${jobs.length} jobs for "${role}"`);
    } catch (err) {
      console.error(`[Indeed] Error searching "${role}": ${err.message}`);
    }
    await delay(3000);
  }

  return allJobs;
}

async function searchRole(role) {
  const query = encodeURIComponent(role);
  const location = encodeURIComponent(config.LOCATION);
  const url = `https://uk.indeed.com/jobs?q=${query}&l=${location}&sort=date&fromage=30`;

  // Write extraction script to a temp file to avoid quoting issues
  const scriptPath = '/tmp/indeed-extract.js';
  fs.writeFileSync(scriptPath, `
    const cards = document.querySelectorAll('.job_seen_beacon, .jobsearch-ResultsList > li, [data-testid="job-card"], .result, .tapItem');
    const jobs = [];
    cards.forEach(el => {
      const titleEl = el.querySelector('h2 a span, .jobTitle a span, h2 a, .jobTitle a, a[data-jk]');
      if (!titleEl) return;
      const title = titleEl.textContent.trim();
      if (!title) return;
      const companyEl = el.querySelector('[data-testid="company-name"], .companyName, .company');
      const locationEl = el.querySelector('[data-testid="text-location"], .companyLocation, .location');
      const salaryEl = el.querySelector('.salary-snippet-container, [data-testid="attribute_snippet_testid"], .estimated-salary, .metadata.salary-snippet-container');
      const descEl = el.querySelector('.job-snippet, .underShelfFooter, td.snip');
      const linkEl = el.querySelector('h2 a, .jobTitle a, a[data-jk]');
      jobs.push({
        title: title,
        company: companyEl ? companyEl.textContent.trim() : '',
        location: locationEl ? locationEl.textContent.trim() : '',
        salary: salaryEl ? salaryEl.textContent.trim() : '',
        description: descEl ? descEl.textContent.trim() : '',
        link: linkEl ? linkEl.href : ''
      });
    });
    JSON.stringify(jobs);
  `);

  try {
    execSync(`browser navigate "${url}"`, { timeout: 30000, encoding: 'utf8' });
    await delay(4000);

    const script = fs.readFileSync(scriptPath, 'utf8').replace(/\n/g, ' ');
    const output = execSync(`browser console exec "${script.replace(/"/g, '\\"')}"`, {
      timeout: 20000,
      encoding: 'utf8',
    });

    const jsonMatch = output.match(/\[.*\]/s);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return parsed
        .filter((j) => j.title)
        .map((j) => ({
          title: j.title,
          company: j.company || 'Unknown',
          location: j.location || config.LOCATION,
          description: j.description || '',
          salary: j.salary || null,
          url: j.link || url,
          source: 'Indeed',
          postedDate: null,
        }));
    }
  } catch (e) {
    console.log(`[Indeed] Browser extraction error: ${e.message?.substring(0, 200)}`);
  }

  return [];
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { scrapeIndeed };
