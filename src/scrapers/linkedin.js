const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../config');

async function scrapeLinkedIn() {
  console.log('[LinkedIn] Starting scrape...');
  const allJobs = [];

  for (const role of config.TARGET_ROLES) {
    try {
      const jobs = await searchRole(role);
      allJobs.push(...jobs);
      console.log(`[LinkedIn] Found ${jobs.length} jobs for "${role}"`);
    } catch (err) {
      console.error(`[LinkedIn] Error searching "${role}": ${err.message}`);
    }
    await delay(2000);
  }

  return allJobs;
}

async function searchRole(role) {
  const query = encodeURIComponent(role);
  const location = encodeURIComponent('London, England, United Kingdom');
  const allJobs = [];
  const seen = new Set();

  // Try LinkedIn guest API with pagination
  for (let page = 0; page < 3; page++) {
    const start = page * 25;
    const apiUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${query}&location=${location}&f_TPR=r2592000&start=${start}`;

    try {
      const resp = await axios.get(apiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-GB,en;q=0.9',
        },
        timeout: 15000,
        maxRedirects: 5,
      });

      const $ = cheerio.load(resp.data);
      let pageJobs = 0;

      $('.base-card, .base-search-card, .job-search-card, li.result-card').each((_, el) => {
        const $el = $(el);
        const title = $el.find('h3, .base-search-card__title, .result-card__title').first().text().trim();
        const company = $el.find('h4, .base-search-card__subtitle, .result-card__subtitle').first().text().trim();
        const loc = $el.find('.job-search-card__location, .result-card__meta-item').first().text().trim();
        const link = $el.find('a.base-card__full-link, a.base-search-card__full-link, a').first().attr('href');
        const dateEl = $el.find('time');
        const date = dateEl.attr('datetime');

        if (!title || title.length < 4) return;
        const key = `${title}|${company}`.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);

        allJobs.push({
          title,
          company: company || 'Unknown',
          location: loc || config.LOCATION,
          description: '',
          salary: null,
          url: link || apiUrl,
          source: 'LinkedIn',
          postedDate: date ? new Date(date) : null,
        });
        pageJobs++;
      });

      if (pageJobs === 0) break; // No more results
      await delay(2000);
    } catch (err) {
      console.log(`[LinkedIn] Page ${page} failed: ${err.message}`);
      if (page === 0) {
        // Try main search page as fallback
        try {
          const fallbackJobs = await scrapeMainPage(query, location);
          return fallbackJobs;
        } catch {}
      }
      break;
    }
  }

  return allJobs;
}

async function scrapeMainPage(query, location) {
  const url = `https://www.linkedin.com/jobs/search/?keywords=${query}&location=${location}&f_TPR=r2592000&position=1&pageNum=0`;
  const resp = await axios.get(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'text/html',
    },
    timeout: 15000,
  });

  const $ = cheerio.load(resp.data);
  const jobs = [];
  const seen = new Set();

  $('.base-card, .base-search-card, .job-search-card').each((_, el) => {
    const $el = $(el);
    const title = $el.find('h3, .base-search-card__title').first().text().trim();
    const company = $el.find('h4, .base-search-card__subtitle').first().text().trim();
    const loc = $el.find('.job-search-card__location').first().text().trim();
    const link = $el.find('a').first().attr('href');
    const dateEl = $el.find('time');
    const date = dateEl.attr('datetime');

    if (!title || title.length < 4) return;
    const key = `${title}|${company}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    jobs.push({
      title,
      company: company || 'Unknown',
      location: loc || config.LOCATION,
      description: '',
      salary: null,
      url: link || url,
      source: 'LinkedIn',
      postedDate: date ? new Date(date) : null,
    });
  });

  return jobs;
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

module.exports = { scrapeLinkedIn };
