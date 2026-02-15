const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../config');

async function scrapeTotaljobs() {
  console.log('[Totaljobs] Starting scrape...');
  const allJobs = [];

  for (const role of config.TARGET_ROLES) {
    try {
      const jobs = await searchRole(role);
      allJobs.push(...jobs);
      console.log(`[Totaljobs] Found ${jobs.length} jobs for "${role}"`);
    } catch (err) {
      console.error(`[Totaljobs] Error searching "${role}": ${err.message}`);
    }
    await delay(2500);
  }

  return allJobs;
}

async function searchRole(role) {
  const jobs = [];
  const slug = role.toLowerCase().replace(/\s+/g, '-');

  for (let page = 1; page <= 3; page++) {
    const url = `https://www.totaljobs.com/jobs/${slug}/in-london?page=${page}`;

    try {
      const resp = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-GB,en;q=0.9',
        },
        timeout: 15000,
        maxRedirects: 5,
        validateStatus: (s) => s < 500,
      });

      if (resp.status >= 400) {
        if (page === 1) throw new Error(`HTTP ${resp.status}`);
        break;
      }

      const $ = cheerio.load(resp.data);
      let pageJobs = 0;

      // Remove all style tags to prevent CSS noise in text extraction
      $('style').remove();

      $('[data-at="job-item"]').each((_, el) => {
        const $el = $(el);

        // Title is inside [data-at="job-item-title"] > a
        const titleEl = $el.find('[data-at="job-item-title"] a').first();
        const title = titleEl.text().trim();
        const link = titleEl.attr('href');
        if (!title) return;

        const company = cleanText($el.find('[data-at="job-item-company-name"]').first().text());
        const location = cleanText($el.find('[data-at="job-item-location"]').first().text());
        const salary = cleanText($el.find('[data-at="job-item-salary-info"]').first().text());
        const description = cleanText($el.find('[data-at="jobcard-content"]').first().text());
        const posted = cleanText($el.find('[data-at="job-item-timeago"]').first().text());

        jobs.push({
          title,
          company: company || 'Unknown',
          location: location || config.LOCATION,
          description: description || '',
          salary: salary || null,
          url: link ? (link.startsWith('http') ? link : `https://www.totaljobs.com${link}`) : null,
          source: 'Totaljobs',
          postedDate: parseRelativeDate(posted),
        });
        pageJobs++;
      });

      if (pageJobs === 0 && page > 1) break;
    } catch (err) {
      if (page === 1) throw err;
      break;
    }

    await delay(2500);
  }

  // Deduplicate
  const seen = new Set();
  return jobs.filter((j) => {
    const key = `${j.title}|${j.company}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseRelativeDate(text) {
  if (!text) return null;
  const lower = text.toLowerCase();
  const now = new Date();
  if (lower.includes('today') || lower.includes('just')) return now;
  if (lower.includes('yesterday')) return new Date(now - 86400000);
  const daysMatch = lower.match(/(\d+)\s*days?\s*ago/);
  if (daysMatch) return new Date(now - parseInt(daysMatch[1]) * 86400000);
  const hoursMatch = lower.match(/(\d+)\s*hours?\s*ago/);
  if (hoursMatch) return now;
  return null;
}

function cleanText(text) {
  if (!text) return '';
  // Remove CSS-like content that leaks from style tags
  return text
    .replace(/\.res-[a-z0-9]+\{[^}]*\}/g, '')
    .replace(/@media[^{]*\{[^}]*\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { scrapeTotaljobs };
