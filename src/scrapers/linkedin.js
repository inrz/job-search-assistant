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
  const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${query}&location=${location}&f_TPR=r2592000&start=0`;

  // LinkedIn guest API endpoint returns HTML fragments
  // Fallback to the main search page
  const urls = [
    url,
    `https://www.linkedin.com/jobs/search/?keywords=${query}&location=${location}&f_TPR=r2592000&position=1&pageNum=0`,
  ];

  for (const searchUrl of urls) {
    try {
      const resp = await axios.get(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-GB,en;q=0.9',
        },
        timeout: 15000,
        maxRedirects: 5,
        validateStatus: (s) => s < 500,
      });

      if (resp.status >= 400) continue;

      const $ = cheerio.load(resp.data);
      const jobs = [];
      const seen = new Set();

      // LinkedIn public pages use base-card / base-search-card
      $('.base-card, .base-search-card, .job-search-card, li.result-card').each((_, el) => {
        const $el = $(el);
        const title = $el.find('h3, .base-search-card__title, .result-card__title').first().text().trim();
        const company = $el.find('h4, .base-search-card__subtitle, .result-card__subtitle').first().text().trim();
        const location = $el.find('.job-search-card__location, .result-card__meta-item').first().text().trim();
        const link = $el.find('a.base-card__full-link, a.base-search-card__full-link, a').first().attr('href');
        const dateEl = $el.find('time');
        const date = dateEl.attr('datetime');

        if (!title || title.length < 4) return;
        const key = `${title}|${company}`.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);

        jobs.push({
          title,
          company: company || 'Unknown',
          location: location || config.LOCATION,
          description: '',
          salary: null,
          url: link || searchUrl,
          source: 'LinkedIn',
          postedDate: date ? new Date(date) : null,
        });
      });

      if (jobs.length > 0) return jobs;
    } catch {
      continue;
    }
  }

  // If API and page both fail, try browser if available
  try {
    const { execSync } = require('child_process');
    const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${query}&location=${location}&f_TPR=r2592000&position=1&pageNum=0`;
    execSync(`browser navigate "${searchUrl}"`, { timeout: 30000, encoding: 'utf8' });
    await delay(3000);
    try { execSync('browser act "Close the sign in modal"', { timeout: 8000 }); } catch {}
    try { execSync('browser act "Scroll down"', { timeout: 8000 }); } catch {}
    await delay(2000);

    const jsCode = `JSON.stringify(Array.from(document.querySelectorAll('.base-card, .job-search-card, li')).filter(el => el.querySelector('h3, .base-search-card__title')).slice(0, 25).map(el => {const t = el.querySelector('h3, .base-search-card__title'); const c = el.querySelector('h4, .base-search-card__subtitle'); const l = el.querySelector('.job-search-card__location'); const d = el.querySelector('time'); const link = el.querySelector('a'); return {title: t ? t.textContent.trim() : '', company: c ? c.textContent.trim() : '', location: l ? l.textContent.trim() : '', date: d ? d.getAttribute('datetime') : '', link: link ? link.href : ''}}).filter(j => j.title.length > 3))`;

    const output = execSync(`browser console exec "${jsCode.replace(/"/g, '\\"')}"`, { timeout: 15000, encoding: 'utf8' });
    const jsonMatch = output.match(/\[.*\]/s);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      const seen = new Set();
      return parsed.filter(j => {
        if (!j.title) return false;
        const key = `${j.title}|${j.company}`.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).map(j => ({
        title: j.title,
        company: j.company || 'Unknown',
        location: j.location || config.LOCATION,
        description: '',
        salary: null,
        url: j.link || searchUrl,
        source: 'LinkedIn',
        postedDate: j.date ? new Date(j.date) : null,
      }));
    }
  } catch {}

  return [];
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

module.exports = { scrapeLinkedIn };
