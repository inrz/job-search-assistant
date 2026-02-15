const { parseCVFromFile, analyzeCV } = require('./cv-parser');
const { scrapeReed } = require('./scrapers/reed');
const { scrapeLinkedIn } = require('./scrapers/linkedin');
const { scrapeTotaljobs } = require('./scrapers/totaljobs');
const { scrapeAdzuna } = require('./scrapers/adzuna');
const { scoreAllJobs } = require('./matcher');
const config = require('./config');

/**
 * Run a full scan: scrape job boards, match against CV, return ranked results.
 * @param {string} cvPath - Path to uploaded PDF
 * @param {object} options - { roles, location }
 * @param {function} onProgress - callback(stage, message) for live updates
 * @returns {object} { rankedJobs, cvData, stats }
 */
async function runScan(cvPath, options = {}, onProgress = () => {}) {
  const roles = options.roles || config.TARGET_ROLES;
  const location = options.location || config.LOCATION;

  // Temporarily override config for this scan
  const origRoles = config.TARGET_ROLES;
  const origLocation = config.LOCATION;
  config.TARGET_ROLES = roles;
  config.LOCATION = location;

  try {
    // 1. Parse CV
    onProgress('cv', 'Parsing your CV...');
    let cvData;
    if (cvPath) {
      cvData = await parseCVFromFile(cvPath);
    } else {
      cvData = analyzeCV(roles.join(' ') + ' ' + location + ' data analytics marketing');
    }
    onProgress('cv', `Found ${cvData.skills.length} skills: ${cvData.skills.slice(0, 6).map(s => s.name).join(', ')}`);

    // 2. Scrape job boards
    onProgress('scrape', 'Starting job board scraping...');
    const allJobs = await scrapeAllBoards(onProgress);
    onProgress('scrape', `Collected ${allJobs.length} total jobs`);

    if (allJobs.length === 0) {
      return {
        rankedJobs: [],
        cvData,
        stats: { totalScraped: 0, sourcesUsed: 0 },
      };
    }

    // 3. Score and rank
    onProgress('match', 'Scoring and ranking matches...');
    const rankedJobs = scoreAllJobs(cvData, allJobs);
    onProgress('match', `Selected top ${rankedJobs.length} matches`);

    const sourcesUsed = new Set(allJobs.map(j => j.source)).size;

    return {
      rankedJobs,
      cvData,
      stats: { totalScraped: allJobs.length, sourcesUsed },
    };
  } finally {
    config.TARGET_ROLES = origRoles;
    config.LOCATION = origLocation;
  }
}

async function scrapeAllBoards(onProgress) {
  const allJobs = [];

  // Only use HTTP-based scrapers that work on headless servers
  const scrapers = [
    { name: 'Reed', fn: scrapeReed },
    { name: 'Totaljobs', fn: scrapeTotaljobs },
    { name: 'LinkedIn', fn: scrapeLinkedIn },
    { name: 'Adzuna', fn: scrapeAdzuna },
  ];

  // Run 2 at a time
  for (let i = 0; i < scrapers.length; i += 2) {
    const batch = scrapers.slice(i, i + 2);
    onProgress('scrape', `Scraping ${batch.map(s => s.name).join(' + ')}...`);

    const results = await Promise.allSettled(
      batch.map(async (scraper) => {
        try {
          const jobs = await withTimeout(scraper.fn(), 60000);
          onProgress('scrape', `${scraper.name}: found ${jobs.length} jobs`);
          return { name: scraper.name, jobs };
        } catch (err) {
          onProgress('scrape', `${scraper.name}: failed (${err.message.substring(0, 60)})`);
          return { name: scraper.name, jobs: [] };
        }
      })
    );

    for (const result of results) {
      if (result.status === 'fulfilled') {
        allJobs.push(...result.value.jobs);
      }
    }
  }

  return allJobs;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
    promise
      .then(val => { clearTimeout(timer); resolve(val); })
      .catch(err => { clearTimeout(timer); reject(err); });
  });
}

module.exports = { runScan };
