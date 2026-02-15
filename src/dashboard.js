const fs = require('fs');
const path = require('path');
const config = require('./config');

function generateDashboard(rankedJobs, cvData, stats) {
  const html = buildHTML(rankedJobs, cvData, stats);
  const outputPath = path.join(config.PATHS.outputs, 'job-matches.html');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, html, 'utf8');
  return outputPath;
}

function generateDashboardHTML(rankedJobs, cvData, stats) {
  return buildHTML(rankedJobs, cvData, stats);
}

function buildHTML(jobs, cvData, stats) {
  const jobCardsHTML = jobs.map((job, i) => buildJobCard(job, i)).join('\n');
  const topSkills = cvData.skills.slice(0, 8).map((s) => s.name);
  const sourceStats = {};
  for (const j of jobs) {
    sourceStats[j.source] = (sourceStats[j.source] || 0) + 1;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Job Match Dashboard</title>
<style>
${getCSS()}
</style>
</head>
<body>
<div class="container">
  <header>
    <h1>Job Match Dashboard</h1>
    <p class="subtitle">Top matches for <strong>${escapeHtml(config.TARGET_ROLES.join(' / '))}</strong> in <strong>${escapeHtml(config.LOCATION)}</strong></p>
    <p class="generated">Generated ${new Date().toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} at ${new Date().toLocaleTimeString('en-GB')}</p>
  </header>

  <section class="stats-bar">
    <div class="stat">
      <span class="stat-value">${stats.totalScraped}</span>
      <span class="stat-label">Jobs Scraped</span>
    </div>
    <div class="stat">
      <span class="stat-value">${jobs.length}</span>
      <span class="stat-label">Top Matches</span>
    </div>
    <div class="stat">
      <span class="stat-value">${jobs.length > 0 ? jobs[0].score : 0}%</span>
      <span class="stat-label">Best Match</span>
    </div>
    <div class="stat">
      <span class="stat-value">${stats.sourcesUsed}</span>
      <span class="stat-label">Sources</span>
    </div>
  </section>

  <section class="cv-summary">
    <h2>Your Profile</h2>
    <div class="skills-tags">
      ${topSkills.map((s) => `<span class="skill-tag">${escapeHtml(s)}</span>`).join('')}
      ${cvData.skills.length > 8 ? `<span class="skill-tag more">+${cvData.skills.length - 8} more</span>` : ''}
    </div>
    ${cvData.experience?.totalYears ? `<p class="exp-years">${cvData.experience.totalYears}+ years experience</p>` : ''}
  </section>

  <section class="controls">
    <div class="filter-group">
      <label for="minScore">Min Score:</label>
      <input type="range" id="minScore" min="0" max="100" value="0" oninput="filterJobs()">
      <span id="minScoreVal">0%</span>
    </div>
    <div class="filter-group">
      <label for="sourceFilter">Source:</label>
      <select id="sourceFilter" onchange="filterJobs()">
        <option value="all">All Sources</option>
        ${Object.keys(sourceStats).map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)} (${sourceStats[s]})</option>`).join('')}
      </select>
    </div>
    <div class="filter-group">
      <label for="sortBy">Sort:</label>
      <select id="sortBy" onchange="sortJobs()">
        <option value="score">Match Score</option>
        <option value="date">Date Posted</option>
        <option value="title">Title A-Z</option>
      </select>
    </div>
  </section>

  <section class="job-list" id="jobList">
    ${jobCardsHTML}
  </section>

  ${jobs.length === 0 ? '<div class="no-results"><p>No matching jobs found. Try adjusting your search criteria or expanding your target roles.</p></div>' : ''}
</div>

<script>
${getJS()}
</script>
</body>
</html>`;
}

function buildJobCard(job, index) {
  const scoreClass = job.score >= 75 ? 'high' : job.score >= 50 ? 'medium' : 'low';
  const postedText = job.postedDate
    ? formatRelativeDate(new Date(job.postedDate))
    : '';

  const breakdownBars = Object.entries(job.breakdown)
    .map(([key, value]) => {
      const label = { title: 'Title', skills: 'Skills', description: 'Relevance', location: 'Location', recency: 'Recency' }[key] || key;
      const maxWeight = config.MATCHING.weights[key] || 20;
      const pct = Math.min(100, value);
      return `<div class="breakdown-row">
        <span class="breakdown-label">${label}</span>
        <div class="breakdown-bar"><div class="breakdown-fill ${scoreClass}" style="width:${pct}%"></div></div>
        <span class="breakdown-val">${Math.round(value * maxWeight / 100)}/${maxWeight}</span>
      </div>`;
    })
    .join('');

  const matchedSkillsHTML = (job.matchedSkills || [])
    .map((s) => `<span class="matched-skill">${escapeHtml(s)}</span>`)
    .join('');

  return `
    <div class="job-card" data-score="${job.score}" data-source="${escapeHtml(job.source)}" data-title="${escapeHtml(job.title)}" data-date="${job.postedDate || ''}">
      <div class="card-main" onclick="toggleDetail(${index})">
        <div class="score-badge ${scoreClass}">${job.score}%</div>
        <div class="card-content">
          <div class="card-header">
            <h3 class="job-title">${escapeHtml(job.title)}</h3>
            <span class="source-badge ${job.source.toLowerCase().replace(/[^a-z]/g, '')}">${escapeHtml(job.source)}</span>
          </div>
          <div class="card-meta">
            <span class="company">${escapeHtml(job.company)}</span>
            <span class="sep">|</span>
            <span class="location">${escapeHtml(job.location)}</span>
            ${job.salary ? `<span class="sep">|</span><span class="salary">${escapeHtml(job.salary)}</span>` : ''}
            ${postedText ? `<span class="sep">|</span><span class="posted">${postedText}</span>` : ''}
          </div>
          ${matchedSkillsHTML ? `<div class="matched-skills">${matchedSkillsHTML}</div>` : ''}
        </div>
        <div class="expand-icon" id="expandIcon${index}">&#9660;</div>
      </div>
      <div class="card-detail" id="detail${index}">
        <div class="detail-grid">
          <div class="detail-left">
            <h4>Description</h4>
            <p class="description-text">${escapeHtml(job.description || 'No description available.').substring(0, 800)}${job.description && job.description.length > 800 ? '...' : ''}</p>
            ${job.url ? `<a href="${escapeHtml(job.url)}" target="_blank" rel="noopener" class="apply-btn">View & Apply &rarr;</a>` : ''}
          </div>
          <div class="detail-right">
            <h4>Match Breakdown</h4>
            ${breakdownBars}
          </div>
        </div>
      </div>
    </div>`;
}

function formatRelativeDate(date) {
  const now = new Date();
  const days = Math.floor((now - date) / (1000 * 60 * 60 * 24));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getCSS() {
  return `
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, sans-serif;
  background: #f0f2f5;
  color: #1a1a2e;
  line-height: 1.5;
}
.container {
  max-width: 1100px;
  margin: 0 auto;
  padding: 24px 16px;
}
header {
  text-align: center;
  margin-bottom: 28px;
}
header h1 {
  font-size: 28px;
  font-weight: 700;
  color: #1a1a2e;
  margin-bottom: 6px;
}
.subtitle {
  font-size: 15px;
  color: #555;
}
.generated {
  font-size: 12px;
  color: #999;
  margin-top: 4px;
}

/* Stats bar */
.stats-bar {
  display: flex;
  gap: 16px;
  justify-content: center;
  margin-bottom: 24px;
  flex-wrap: wrap;
}
.stat {
  background: #fff;
  border-radius: 10px;
  padding: 16px 28px;
  text-align: center;
  box-shadow: 0 1px 3px rgba(0,0,0,.08);
  min-width: 130px;
}
.stat-value {
  display: block;
  font-size: 26px;
  font-weight: 700;
  color: #2563eb;
}
.stat-label {
  display: block;
  font-size: 12px;
  color: #888;
  text-transform: uppercase;
  letter-spacing: .5px;
  margin-top: 2px;
}

/* CV summary */
.cv-summary {
  background: #fff;
  border-radius: 10px;
  padding: 18px 24px;
  margin-bottom: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.cv-summary h2 {
  font-size: 16px;
  margin-bottom: 10px;
  color: #333;
}
.skills-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.skill-tag {
  background: #e8f0fe;
  color: #2563eb;
  padding: 4px 10px;
  border-radius: 14px;
  font-size: 12px;
  font-weight: 500;
}
.skill-tag.more {
  background: #f0f0f0;
  color: #888;
}
.exp-years {
  font-size: 13px;
  color: #666;
  margin-top: 8px;
}

/* Controls */
.controls {
  display: flex;
  gap: 20px;
  align-items: center;
  margin-bottom: 20px;
  flex-wrap: wrap;
  background: #fff;
  padding: 14px 20px;
  border-radius: 10px;
  box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.filter-group {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.filter-group label {
  font-weight: 500;
  color: #555;
}
.filter-group select, .filter-group input[type="range"] {
  border: 1px solid #ddd;
  border-radius: 6px;
  padding: 5px 8px;
  font-size: 13px;
  background: #fff;
}
#minScoreVal {
  font-size: 13px;
  font-weight: 600;
  color: #2563eb;
  min-width: 32px;
}

/* Job cards */
.job-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.job-card {
  background: #fff;
  border-radius: 10px;
  box-shadow: 0 1px 3px rgba(0,0,0,.08);
  overflow: hidden;
  transition: box-shadow .2s;
}
.job-card:hover {
  box-shadow: 0 4px 12px rgba(0,0,0,.12);
}
.card-main {
  display: flex;
  align-items: center;
  padding: 16px 20px;
  cursor: pointer;
  gap: 16px;
}
.score-badge {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 700;
  flex-shrink: 0;
  color: #fff;
}
.score-badge.high { background: linear-gradient(135deg, #10b981, #059669); }
.score-badge.medium { background: linear-gradient(135deg, #f59e0b, #d97706); }
.score-badge.low { background: linear-gradient(135deg, #9ca3af, #6b7280); }
.card-content {
  flex: 1;
  min-width: 0;
}
.card-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.job-title {
  font-size: 16px;
  font-weight: 600;
  color: #1a1a2e;
}
.source-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 10px;
  text-transform: uppercase;
  letter-spacing: .3px;
}
.source-badge.adzuna { background: #dbeafe; color: #2563eb; }
.source-badge.reed { background: #dcfce7; color: #16a34a; }
.source-badge.indeed { background: #fef3c7; color: #b45309; }
.source-badge.cvlibrary { background: #f3e8ff; color: #7c3aed; }
.source-badge.linkedin { background: #dbeafe; color: #0a66c2; }
.source-badge.totaljobs { background: #fce7f3; color: #be185d; }
.card-meta {
  font-size: 13px;
  color: #666;
  margin-top: 4px;
}
.sep { margin: 0 6px; color: #ddd; }
.salary { color: #059669; font-weight: 500; }
.posted { color: #888; }
.matched-skills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}
.matched-skill {
  background: #f0fdf4;
  color: #16a34a;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 500;
}
.expand-icon {
  font-size: 12px;
  color: #bbb;
  flex-shrink: 0;
  transition: transform .2s;
}
.expand-icon.open { transform: rotate(180deg); }

/* Detail panel */
.card-detail {
  display: none;
  border-top: 1px solid #eee;
  padding: 20px;
  background: #fafbfc;
}
.card-detail.open { display: block; }
.detail-grid {
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 24px;
}
.detail-left h4, .detail-right h4 {
  font-size: 13px;
  text-transform: uppercase;
  color: #888;
  letter-spacing: .5px;
  margin-bottom: 10px;
}
.description-text {
  font-size: 13px;
  line-height: 1.6;
  color: #444;
  white-space: pre-wrap;
  word-break: break-word;
}
.apply-btn {
  display: inline-block;
  margin-top: 14px;
  padding: 8px 20px;
  background: #2563eb;
  color: #fff;
  text-decoration: none;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  transition: background .2s;
}
.apply-btn:hover { background: #1d4ed8; }

/* Breakdown bars */
.breakdown-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.breakdown-label {
  font-size: 12px;
  color: #666;
  width: 65px;
  flex-shrink: 0;
}
.breakdown-bar {
  flex: 1;
  height: 8px;
  background: #e5e7eb;
  border-radius: 4px;
  overflow: hidden;
}
.breakdown-fill {
  height: 100%;
  border-radius: 4px;
  transition: width .3s;
}
.breakdown-fill.high { background: #10b981; }
.breakdown-fill.medium { background: #f59e0b; }
.breakdown-fill.low { background: #9ca3af; }
.breakdown-val {
  font-size: 11px;
  color: #999;
  width: 36px;
  text-align: right;
  flex-shrink: 0;
}

.no-results {
  text-align: center;
  padding: 48px;
  color: #888;
  font-size: 15px;
}

@media (max-width: 768px) {
  .detail-grid { grid-template-columns: 1fr; }
  .stats-bar { gap: 8px; }
  .stat { min-width: 100px; padding: 12px 16px; }
  .stat-value { font-size: 20px; }
  .controls { flex-direction: column; gap: 12px; }
  .card-main { flex-wrap: wrap; }
}
`;
}

function getJS() {
  return `
function toggleDetail(idx) {
  const detail = document.getElementById('detail' + idx);
  const icon = document.getElementById('expandIcon' + idx);
  detail.classList.toggle('open');
  icon.classList.toggle('open');
}

function filterJobs() {
  const minScore = parseInt(document.getElementById('minScore').value);
  document.getElementById('minScoreVal').textContent = minScore + '%';
  const source = document.getElementById('sourceFilter').value;

  document.querySelectorAll('.job-card').forEach(card => {
    const score = parseInt(card.dataset.score);
    const cardSource = card.dataset.source;
    const show = score >= minScore && (source === 'all' || cardSource === source);
    card.style.display = show ? '' : 'none';
  });
}

function sortJobs() {
  const sortBy = document.getElementById('sortBy').value;
  const list = document.getElementById('jobList');
  const cards = Array.from(list.querySelectorAll('.job-card'));

  cards.sort((a, b) => {
    if (sortBy === 'score') return parseInt(b.dataset.score) - parseInt(a.dataset.score);
    if (sortBy === 'title') return a.dataset.title.localeCompare(b.dataset.title);
    if (sortBy === 'date') {
      const da = a.dataset.date ? new Date(a.dataset.date) : new Date(0);
      const db = b.dataset.date ? new Date(b.dataset.date) : new Date(0);
      return db - da;
    }
    return 0;
  });

  cards.forEach(c => list.appendChild(c));
}
`;
}

module.exports = { generateDashboard, generateDashboardHTML };
