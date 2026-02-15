const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../config');

async function scrapeReed() {
  console.log('[Reed] Starting scrape...');
  const allJobs = [];

  for (const role of config.TARGET_ROLES) {
    try {
      const jobs = await searchRole(role);
      allJobs.push(...jobs);
      console.log(`[Reed] Found ${jobs.length} jobs for "${role}"`);
    } catch (err) {
      console.error(`[Reed] Error searching "${role}": ${err.message}`);
    }
    await delay(2000);
  }

  // Fetch descriptions for top candidates
  const toFetch = allJobs.filter((j) => j.url && !j.description);
  console.log(`[Reed] Fetching descriptions for ${Math.min(toFetch.length, 40)} listings...`);
  let fetched = 0;
  for (let i = 0; i < Math.min(toFetch.length, 40); i += 5) {
    const batch = toFetch.slice(i, i + 5);
    const results = await Promise.allSettled(
      batch.map((job) => fetchJobDescription(job))
    );
    fetched += results.filter((r) => r.status === 'fulfilled').length;
    await delay(1200);
  }
  console.log(`[Reed] Fetched ${allJobs.filter((j) => j.description).length} descriptions`);

  return allJobs;
}

async function searchRole(role) {
  const jobs = [];
  const slug = role.toLowerCase().replace(/\s+/g, '-');

  for (let page = 0; page < 3; page++) {
    const offset = page > 0 ? `?pageno=${page + 1}` : '';
    const url = `https://www.reed.co.uk/jobs/${slug}-jobs-in-london${offset}`;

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

      // Reed uses data-qa="job-card" on article elements
      $('[data-qa="job-card"], article').each((_, el) => {
        const $el = $(el);

        const titleEl = $el.find('[data-qa="job-card-title"]').first();
        const title = titleEl.text().trim();
        if (!title) return;

        const link = titleEl.attr('href');
        const salary = $el.find('[data-qa="job-metadata-salary"]').first().text().trim();
        const location = $el.find('[data-qa="job-metadata-location"]').first().text().trim();

        // Company is inside job-posted-by as a link
        const postedBy = $el.find('[data-qa="job-posted-by"]');
        const company = postedBy.find('a.gtmJobListingPostedBy, a[data-element="recruiter"]').first().text().trim();
        const postedText = postedBy.text().trim();

        // Try to get description if visible
        const description = $el.find('[data-qa="job-card-description"], p.description').first().text().trim();

        jobs.push({
          title,
          company: company || 'Unknown',
          location: location || config.LOCATION,
          description: description || '',
          salary: salary || null,
          url: link ? (link.startsWith('http') ? link : `https://www.reed.co.uk${link}`) : null,
          source: 'Reed',
          postedDate: parsePostedDate(postedText),
        });
        pageJobs++;
      });

      if (pageJobs === 0 && page > 0) break;
    } catch (err) {
      if (page === 0) throw err;
      break;
    }

    await delay(2000);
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

async function fetchJobDescription(job) {
  try {
    const resp = await axios.get(job.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html',
        'Accept-Language': 'en-GB,en;q=0.9',
      },
      timeout: 10000,
    });

    const cheerio = require('cheerio');
    const $ = cheerio.load(resp.data);

    // Reed job detail page selectors
    const desc =
      $('[data-qa="job-description"], .job-description, [itemprop="description"], .description').first().text().trim() ||
      $('main p').map((_, el) => $(el).text().trim()).get().join(' ');

    if (desc && desc.length > 20) {
      job.description = desc.substring(0, 2000);
    }
  } catch {
    // Silently skip failed description fetches
  }
}

function parsePostedDate(text) {
  if (!text) return null;
  const lower = text.toLowerCase();

  // "4 days ago by Company" or "20 January by Company"
  if (lower.includes('today') || lower.includes('just')) return new Date();
  if (lower.includes('yesterday')) return new Date(Date.now() - 86400000);

  const daysMatch = lower.match(/(\d+)\s*days?\s*ago/);
  if (daysMatch) return new Date(Date.now() - parseInt(daysMatch[1]) * 86400000);

  // "20 January" format
  const dateMatch = lower.match(/(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)/);
  if (dateMatch) {
    const months = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
    const day = parseInt(dateMatch[1]);
    const month = months[dateMatch[2]];
    const year = new Date().getFullYear();
    return new Date(year, month, day);
  }

  return null;
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { scrapeReed };
