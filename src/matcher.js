const natural = require('natural');
const config = require('./config');

const TfIdf = natural.TfIdf;
const tokenizer = new natural.WordTokenizer();

function scoreAllJobs(cvData, jobs) {
  // Build TF-IDF corpus: first doc is CV, rest are job descriptions
  const tfidf = new TfIdf();
  tfidf.addDocument(cvData.rawText.toLowerCase());
  for (const job of jobs) {
    tfidf.addDocument(`${job.title} ${job.description}`.toLowerCase());
  }

  const scored = jobs.map((job, idx) => {
    const breakdown = {};

    breakdown.title = scoreTitleMatch(cvData, job);
    breakdown.skills = scoreSkillsMatch(cvData, job);
    breakdown.description = scoreDescriptionMatch(tfidf, idx + 1, cvData);
    breakdown.location = scoreLocationMatch(job);
    breakdown.recency = scoreRecency(job);

    // Adjust weights when description is short/missing -- redistribute to title and skills
    const weights = { ...config.MATCHING.weights };
    const descLen = (job.description || '').length;
    if (descLen < 50) {
      // No meaningful description -- shift weight to title and skills
      weights.title += weights.description * 0.5;
      weights.skills += weights.description * 0.5;
      weights.description = 0;
    } else if (descLen < 200) {
      // Short description -- partial shift
      const shift = weights.description * 0.3;
      weights.title += shift * 0.5;
      weights.skills += shift * 0.5;
      weights.description -= shift;
    }

    const totalWeight = weights.title + weights.skills + weights.description + weights.location + weights.recency;
    const totalScore =
      breakdown.title * (weights.title / totalWeight) +
      breakdown.skills * (weights.skills / totalWeight) +
      breakdown.description * (weights.description / totalWeight) +
      breakdown.location * (weights.location / totalWeight) +
      breakdown.recency * (weights.recency / totalWeight);

    return {
      ...job,
      score: Math.round(Math.min(100, totalScore)),
      breakdown: {
        title: Math.round(breakdown.title),
        skills: Math.round(breakdown.skills),
        description: Math.round(breakdown.description),
        location: Math.round(breakdown.location),
        recency: Math.round(breakdown.recency),
      },
      matchedSkills: findMatchedSkills(cvData, job),
    };
  });

  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);

  // Deduplicate by title+company (keep higher score)
  const seen = new Set();
  const deduped = scored.filter((j) => {
    const key = normalizeForDedup(j.title, j.company);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Filter minimum score and return top N
  return deduped
    .filter((j) => j.score >= config.MATCHING.minScore)
    .slice(0, config.MATCHING.topResults);
}

function scoreTitleMatch(cvData, job) {
  const jobTitleLower = job.title.toLowerCase();
  let bestScore = 0;

  for (const [targetRole, synonyms] of Object.entries(config.TITLE_SYNONYMS)) {
    for (const synonym of synonyms) {
      if (jobTitleLower.includes(synonym)) {
        // Exact synonym match
        bestScore = Math.max(bestScore, 95);
      } else {
        // Partial word overlap
        const synWords = synonym.split(/\s+/);
        const titleWords = jobTitleLower.split(/\s+/);
        const overlap = synWords.filter((w) => titleWords.some((tw) => tw.includes(w) || w.includes(tw)));
        const ratio = overlap.length / synWords.length;
        if (ratio > 0.5) {
          bestScore = Math.max(bestScore, ratio * 70);
        }
      }
    }
  }

  // Also check CV recent roles
  for (const cvRole of cvData.experience?.roles || []) {
    const cvRoleLower = cvRole.toLowerCase();
    if (jobTitleLower.includes(cvRoleLower) || cvRoleLower.includes(jobTitleLower)) {
      bestScore = Math.max(bestScore, 85);
    }
    // Word overlap with CV roles
    const cvWords = cvRoleLower.split(/\s+/).filter((w) => w.length > 2);
    const titleWords = jobTitleLower.split(/\s+/).filter((w) => w.length > 2);
    const overlap = cvWords.filter((w) => titleWords.includes(w));
    if (overlap.length > 0) {
      bestScore = Math.max(bestScore, (overlap.length / Math.max(cvWords.length, 1)) * 60);
    }
  }

  return bestScore;
}

function scoreSkillsMatch(cvData, job) {
  const cvSkills = cvData.skills.map((s) => s.name.toLowerCase());
  if (cvSkills.length === 0) return 50; // Neutral if no skills extracted

  const jobText = `${job.title} ${job.description}`.toLowerCase();

  let matched = 0;
  let totalWeight = 0;

  for (const skill of cvSkills) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    // Weight technical skills higher
    const weight = isTechnicalSkill(skill) ? 2 : 1;
    totalWeight += weight;
    if (regex.test(jobText)) {
      matched += weight;
    }
  }

  if (totalWeight === 0) return 50;
  return (matched / totalWeight) * 100;
}

function isTechnicalSkill(skill) {
  const technical = new Set([
    'python', 'sql', 'r', 'excel', 'tableau', 'power bi', 'looker',
    'google analytics', 'ga4', 'bigquery', 'snowflake', 'pandas',
    'numpy', 'jupyter', 'databricks', 'dbt', 'airflow', 'spark',
    'google ads', 'facebook ads', 'meta ads', 'ppc', 'sem', 'seo',
    'hubspot', 'salesforce', 'marketo', 'javascript', 'react',
    'aws', 'gcp', 'azure', 'docker', 'git', 'api',
    'mysql', 'postgresql', 'mongodb', 'redis',
    'machine learning', 'tensorflow', 'pytorch', 'scikit-learn',
  ]);
  return technical.has(skill.toLowerCase());
}

function scoreDescriptionMatch(tfidf, jobDocIndex, cvData) {
  // Get top terms from CV (doc 0)
  const cvTerms = {};
  tfidf.listTerms(0).slice(0, 60).forEach((item) => {
    cvTerms[item.term] = item.tfidf;
  });

  // Get top terms from job description
  const jobTerms = {};
  try {
    tfidf.listTerms(jobDocIndex).slice(0, 60).forEach((item) => {
      jobTerms[item.term] = item.tfidf;
    });
  } catch {
    return 50;
  }

  // Compute cosine similarity
  const allTerms = new Set([...Object.keys(cvTerms), ...Object.keys(jobTerms)]);
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const term of allTerms) {
    const a = cvTerms[term] || 0;
    const b = jobTerms[term] || 0;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 50;

  const similarity = dotProduct / denom;
  // Scale to 0-100
  return similarity * 100;
}

function scoreLocationMatch(job) {
  const loc = (job.location || '').toLowerCase();

  if (loc.includes('london') || loc.includes('greater london') || loc.includes('central london')) {
    return 100;
  }
  if (loc.includes('remote') || loc.includes('work from home') || loc.includes('wfh')) {
    return 100;
  }
  if (loc.includes('hybrid')) {
    return 90;
  }
  // Other UK locations
  if (loc.includes('uk') || loc.includes('england') || loc.includes('united kingdom')) {
    return 50;
  }
  // If location empty, assume it could be London
  if (!loc) return 60;

  return 20;
}

function scoreRecency(job) {
  if (!job.postedDate) return 50; // Unknown date gets neutral score

  const now = new Date();
  const daysAgo = (now - new Date(job.postedDate)) / (1000 * 60 * 60 * 24);

  if (daysAgo <= 3) return 100;
  if (daysAgo <= 7) return 80;
  if (daysAgo <= 14) return 60;
  if (daysAgo <= 30) return 40;
  return 20;
}

function findMatchedSkills(cvData, job) {
  const jobText = `${job.title} ${job.description}`.toLowerCase();
  return cvData.skills
    .filter((s) => {
      const escaped = s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(jobText);
    })
    .map((s) => s.name)
    .slice(0, 12);
}

function normalizeForDedup(title, company) {
  return `${title}|${company}`
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .substring(0, 80);
}

module.exports = { scoreAllJobs };
