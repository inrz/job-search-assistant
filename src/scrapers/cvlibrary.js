const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../config');

async function scrapeCVLibrary() {
  console.log('[CV-Library] Starting scrape...');
  const allJobs = [];

  for (const role of config.TARGET_ROLES) {
    try {
      const jobs = await searchRole(role);
      allJobs.push(...jobs);
      console.log(`[CV-Library] Found ${jobs.length} jobs for "${role}"`);
    } catch (err) {
      console.error(`[CV-Library] Error searching "${role}": ${err.message}`);
    }
    await delay(3000);
  }

  return allJobs;
}

async function searchRole(role) {
  const jobs = [];
  const query = encodeURIComponent(role);

  for (let page = 1; page <= 2; page++) {
    const url = `https://www.cv-library.co.uk/search-jobs?q=${query}&geo=${encodeURIComponent(config.LOCATION)}&distance=15&salarytype=annum&page=${page}`;

    try {
      const resp = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-GB,en;q=0.9',
        },
        timeout: 15000,
      });

      const $ = cheerio.load(resp.data);
      let pageJobs = 0;

      // CV-Library job card selectors
      $('[data-testid="job-card"], .job__card, article.job, .search-result').each((_, el) => {
        const $el = $(el);
        const title = $el.find('h2 a, .job__title a, [data-testid="job-title"], h3 a').first().text().trim();
        const company = $el.find('.job__company, [data-testid="job-company"], .company').first().text().trim();
        const location = $el.find('.job__location, [data-testid="job-location"], .location').first().text().trim();
        const salary = $el.find('.job__salary, [data-testid="job-salary"], .salary').first().text().trim();
        const description = $el.find('.job__description, [data-testid="job-description"], .description, p').first().text().trim();
        const link = $el.find('h2 a, .job__title a, h3 a').first().attr('href');
        const posted = $el.find('.job__posted, .posted, time').first().text().trim();

        if (title) {
          jobs.push({
            title,
            company: company || 'Unknown',
            location: location || config.LOCATION,
            description: description || '',
            salary: salary || null,
            url: link ? (link.startsWith('http') ? link : `https://www.cv-library.co.uk${link}`) : null,
            source: 'CV-Library',
            postedDate: parseRelativeDate(posted),
          });
          pageJobs++;
        }
      });

      // Fallback: generic listing patterns
      if (pageJobs === 0) {
        $('a[href*="/job/"]').each((_, el) => {
          const $el = $(el);
          const title = $el.text().trim();
          const link = $el.attr('href');
          if (title && title.length > 5 && title.length < 100) {
            const parent = $el.closest('div, li, article');
            jobs.push({
              title,
              company: parent.find('[class*="company"]').first().text().trim() || 'Unknown',
              location: parent.find('[class*="location"]').first().text().trim() || config.LOCATION,
              description: parent.find('p, [class*="description"], [class*="snippet"]').first().text().trim() || '',
              salary: parent.find('[class*="salary"]').first().text().trim() || null,
              url: link.startsWith('http') ? link : `https://www.cv-library.co.uk${link}`,
              source: 'CV-Library',
              postedDate: null,
            });
          }
        });
      }

      if (pageJobs === 0 && page > 1) break;
    } catch (err) {
      if (page === 1) throw err;
      break;
    }

    await delay(3000);
  }

  // Deduplicate by title+company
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
  return null;
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { scrapeCVLibrary };
