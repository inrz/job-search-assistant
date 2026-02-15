const fs = require('fs');
const path = require('path');
const config = require('./config');
const { parseCVFromFile } = require('./cv-parser');
const { scrapeAdzuna } = require('./scrapers/adzuna');
const { scrapeReed } = require('./scrapers/reed');
const { scrapeIndeed } = require('./scrapers/indeed');
const { scrapeCVLibrary } = require('./scrapers/cvlibrary');
const { scrapeTotaljobs } = require('./scrapers/totaljobs');
const { scrapeLinkedIn } = require('./scrapers/linkedin');
const { scoreAllJobs } = require('./matcher');
const { generateDashboard } = require('./dashboard');

async function main() {
  console.log('='.repeat(60));
  console.log('  Job Match Service');
  console.log(`  Roles: ${config.TARGET_ROLES.join(', ')}`);
  console.log(`  Location: ${config.LOCATION}`);
  console.log('='.repeat(60));

  // Step 1: Find and parse CV
  console.log('\n[1/4] Parsing CV...');
  const cvData = await loadCV();
  console.log(`  Skills found: ${cvData.skills.length}`);
  console.log(`  Top skills: ${cvData.skills.slice(0, 8).map((s) => s.name).join(', ')}`);
  if (cvData.experience?.totalYears) {
    console.log(`  Experience: ~${cvData.experience.totalYears} years`);
  }
  if (cvData.experience?.roles?.length > 0) {
    console.log(`  Roles: ${cvData.experience.roles.slice(0, 3).join(', ')}`);
  }

  // Step 2: Scrape job boards
  console.log('\n[2/4] Scraping job boards...');
  const allJobs = await scrapeAllBoards();
  console.log(`\n  Total jobs collected: ${allJobs.length}`);

  if (allJobs.length === 0) {
    console.error('\nNo jobs were scraped from any source. Check network and try again.');
    process.exit(1);
  }

  // Step 3: Score and rank
  console.log('\n[3/4] Scoring and ranking jobs...');
  const rankedJobs = scoreAllJobs(cvData, allJobs);
  console.log(`  Top ${rankedJobs.length} matches selected`);
  if (rankedJobs.length > 0) {
    console.log(`  Best match: "${rankedJobs[0].title}" at ${rankedJobs[0].company} (${rankedJobs[0].score}%)`);
  }

  // Step 4: Generate dashboard
  console.log('\n[4/4] Generating dashboard...');
  const sourcesUsed = new Set(allJobs.map((j) => j.source)).size;
  const outputPath = generateDashboard(rankedJobs, cvData, {
    totalScraped: allJobs.length,
    sourcesUsed,
  });

  console.log('\n' + '='.repeat(60));
  console.log('  DONE!');
  console.log(`  Dashboard: ${outputPath}`);
  console.log(`  ${rankedJobs.length} matches from ${allJobs.length} scraped jobs`);
  console.log('='.repeat(60));
}

async function loadCV() {
  // Look for PDF files in uploads directory
  const uploadsDir = config.PATHS.uploads;
  const files = fs.readdirSync(uploadsDir);
  const pdfFiles = files.filter((f) => f.toLowerCase().endsWith('.pdf'));

  if (pdfFiles.length > 0) {
    const cvPath = path.join(uploadsDir, pdfFiles[0]);
    console.log(`  Found CV: ${pdfFiles[0]}`);
    return await parseCVFromFile(cvPath);
  }

  // Check for text files
  const textFiles = files.filter((f) => /\.(txt|docx?)$/i.test(f));
  if (textFiles.length > 0) {
    const cvPath = path.join(uploadsDir, textFiles[0]);
    console.log(`  Found CV: ${textFiles[0]}`);
    const text = fs.readFileSync(cvPath, 'utf8');
    const { analyzeCV } = require('./cv-parser');
    return analyzeCV(text);
  }

  console.warn('  WARNING: No CV found in uploads/. Using empty profile.');
  console.warn('  Place your PDF resume in the uploads/ folder and re-run.');
  // Return a minimal profile so scoring still works
  const { analyzeCV } = require('./cv-parser');
  return analyzeCV(config.TARGET_ROLES.join(' ') + ' London data analytics marketing');
}

async function scrapeAllBoards() {
  const allJobs = [];
  const scrapers = [
    { name: 'Reed', fn: scrapeReed },
    { name: 'LinkedIn', fn: scrapeLinkedIn },
    { name: 'Adzuna', fn: scrapeAdzuna },
    { name: 'Totaljobs', fn: scrapeTotaljobs },
    { name: 'Indeed', fn: scrapeIndeed },
    { name: 'CV-Library', fn: scrapeCVLibrary },
  ];

  // Run scrapers with concurrency limit (2 at a time to be polite)
  for (let i = 0; i < scrapers.length; i += 2) {
    const batch = scrapers.slice(i, i + 2);
    const results = await Promise.allSettled(
      batch.map(async (scraper) => {
        try {
          const jobs = await withTimeout(scraper.fn(), 60000);
          return { name: scraper.name, jobs };
        } catch (err) {
          console.error(`[${scraper.name}] Failed: ${err.message}`);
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
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
