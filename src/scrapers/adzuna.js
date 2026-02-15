const axios = require('axios');
const config = require('../config');

const BASE_URL = 'https://api.adzuna.com/v1/api/jobs/gb/search';

// Adzuna free API - sign up at https://developer.adzuna.com/
// Falls back to browser-based scraping if no API keys
async function scrapeAdzuna() {
  console.log('[Adzuna] Starting scrape...');
  const allJobs = [];

  for (const role of config.TARGET_ROLES) {
    try {
      const jobs = await searchRole(role);
      allJobs.push(...jobs);
      console.log(`[Adzuna] Found ${jobs.length} jobs for "${role}"`);
    } catch (err) {
      console.error(`[Adzuna] Error searching "${role}": ${err.message}`);
      // Fallback to web scraping
      try {
        const fallbackJobs = await scrapeAdzunaWeb(role);
        allJobs.push(...fallbackJobs);
        console.log(`[Adzuna] Fallback found ${fallbackJobs.length} jobs for "${role}"`);
      } catch (e2) {
        console.error(`[Adzuna] Fallback also failed for "${role}": ${e2.message}`);
      }
    }
  }

  return allJobs;
}

async function searchRole(role) {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;

  if (!appId || !appKey) {
    throw new Error('No Adzuna API credentials - using web fallback');
  }

  const jobs = [];
  for (let page = 1; page <= 2; page++) {
    const resp = await axios.get(`${BASE_URL}/${page}`, {
      params: {
        app_id: appId,
        app_key: appKey,
        what: role,
        where: config.LOCATION,
        results_per_page: 50,
        sort_by: 'date',
        max_days_old: 30,
      },
      timeout: 15000,
    });

    for (const r of resp.data.results || []) {
      jobs.push(normalizeJob(r));
    }

    await delay(1000);
  }
  return jobs;
}

async function scrapeAdzunaWeb(role) {
  const cheerio = require('cheerio');
  const { execSync } = require('child_process');

  // Use browser to navigate to Adzuna search page
  const slug = role.toLowerCase().replace(/\s+/g, '-');
  const url = `https://www.adzuna.co.uk/search?ac=London&q=${encodeURIComponent(role)}&w=London`;

  try {
    // Try browser-based extraction
    execSync(`browser navigate "${url}"`, { timeout: 30000, encoding: 'utf8' });
    await delay(3000);

    const output = execSync(
      `browser console exec "JSON.stringify(Array.from(document.querySelectorAll('a[data-aid], .result, article, [class*=\\"job-card\\"], [class*=\\"JobCard\\"]')).slice(0, 30).map(el => ({ title: (el.querySelector('h2, h3, [class*=\\"title\\"]') || el).textContent.trim().substring(0, 120), company: (el.querySelector('[class*=\\"company\\"], [class*=\\"Company\\"]') || {}).textContent || '', location: (el.querySelector('[class*=\\"location\\"], [class*=\\"Location\\"]') || {}).textContent || '', salary: (el.querySelector('[class*=\\"salary\\"], [class*=\\"Salary\\"]') || {}).textContent || '', description: (el.querySelector('p, [class*=\\"desc\\"], [class*=\\"snippet\\"]') || {}).textContent || '', link: el.tagName === 'A' ? el.href : (el.querySelector('a') || {}).href || '' })).filter(j => j.title && j.title.length > 5))"`,
      { timeout: 20000, encoding: 'utf8' }
    );

    const jsonMatch = output.match(/\[.*\]/s);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return parsed.map((j) => ({
        title: j.title.trim(),
        company: (j.company || '').trim() || 'Unknown',
        location: (j.location || '').trim() || config.LOCATION,
        description: (j.description || '').trim(),
        salary: (j.salary || '').trim() || null,
        url: j.link || url,
        source: 'Adzuna',
        postedDate: null,
      }));
    }
  } catch (e) {
    console.log(`[Adzuna] Browser fallback error: ${e.message}`);
  }

  // HTTP fallback
  const resp = await axios.get(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-GB,en;q=0.9',
    },
    timeout: 15000,
    maxRedirects: 5,
    validateStatus: (s) => s < 500,
  });

  if (resp.status >= 400) {
    throw new Error(`HTTP ${resp.status}`);
  }

  const $ = cheerio.load(resp.data);
  const jobs = [];

  $('a[data-aid], [data-testid="job-card"], .ui-job-card, article.job, .result').each((_, el) => {
    const $el = $(el);
    const title = $el.find('h2, h3, [class*="title"]').first().text().trim() || $el.text().trim().substring(0, 100);
    const company = $el.find('[class*="company"]').first().text().trim();
    const location = $el.find('[class*="location"]').first().text().trim();
    const description = $el.find('p, [class*="desc"], [class*="snippet"]').first().text().trim();
    const link = $el.is('a') ? $el.attr('href') : $el.find('a').first().attr('href');
    const salary = $el.find('[class*="salary"]').first().text().trim();

    if (title && title.length > 5) {
      jobs.push({
        title,
        company: company || 'Unknown',
        location: location || config.LOCATION,
        description: description || '',
        salary: salary || null,
        url: link ? (link.startsWith('http') ? link : `https://www.adzuna.co.uk${link}`) : null,
        source: 'Adzuna',
        postedDate: null,
      });
    }
  });

  return jobs;
}

function normalizeJob(r) {
  return {
    title: r.title || '',
    company: r.company?.display_name || 'Unknown',
    location: r.location?.display_name || config.LOCATION,
    description: r.description || '',
    salary: formatSalary(r.salary_min, r.salary_max),
    salaryMin: r.salary_min || null,
    salaryMax: r.salary_max || null,
    url: r.redirect_url || null,
    source: 'Adzuna',
    postedDate: r.created ? new Date(r.created) : null,
  };
}

function formatSalary(min, max) {
  if (!min && !max) return null;
  const fmt = (n) => `£${Math.round(n / 1000)}k`;
  if (min && max && min !== max) return `${fmt(min)} - ${fmt(max)}`;
  return fmt(min || max);
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { scrapeAdzuna };
