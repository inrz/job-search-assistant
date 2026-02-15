const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const config = require('./config');

async function parseCVFromFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  const pdf = await pdfParse(buffer);
  return analyzeCV(pdf.text);
}

function analyzeCV(rawText) {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const textLower = text.toLowerCase();

  return {
    rawText: text,
    skills: extractSkills(textLower),
    keywords: extractKeywords(textLower),
    experience: extractExperience(text),
    education: extractEducation(text),
    profile: extractProfile(text),
  };
}

function extractSkills(textLower) {
  const found = [];
  for (const skill of config.SKILLS_DICTIONARY) {
    // Match whole word/phrase boundaries
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(textLower)) {
      // Count occurrences
      const matches = textLower.match(new RegExp(escaped, 'gi'));
      found.push({
        name: skill,
        count: matches ? matches.length : 1,
      });
    }
  }
  // Sort by frequency
  found.sort((a, b) => b.count - a.count);
  return found;
}

function extractKeywords(textLower) {
  // Extract meaningful words (3+ chars), remove stop words
  const stopWords = new Set([
    'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can',
    'had', 'her', 'was', 'one', 'our', 'out', 'has', 'have', 'been',
    'will', 'with', 'this', 'that', 'from', 'they', 'were', 'which',
    'their', 'would', 'about', 'there', 'these', 'other', 'than',
    'into', 'over', 'also', 'some', 'such', 'when', 'what', 'then',
    'each', 'more', 'most', 'only', 'very', 'just', 'where', 'after',
    'being', 'those', 'while', 'through', 'between', 'using', 'including',
    'based', 'working', 'across', 'within', 'under', 'during',
  ]);

  const words = textLower.match(/\b[a-z]{3,}\b/g) || [];
  const freq = {};
  for (const w of words) {
    if (!stopWords.has(w)) {
      freq[w] = (freq[w] || 0) + 1;
    }
  }
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80)
    .map(([word, count]) => ({ word, count }));
}

function extractExperience(text) {
  // Try to find year ranges like 2018-2023, 2019 - Present
  const yearRanges = text.match(/\b(20\d{2})\s*[-–—to]+\s*(20\d{2}|[Pp]resent|[Cc]urrent)\b/g) || [];
  let totalYears = 0;
  const roles = [];

  for (const range of yearRanges) {
    const match = range.match(/(20\d{2})\s*[-–—to]+\s*(20\d{2}|[Pp]resent|[Cc]urrent)/);
    if (match) {
      const start = parseInt(match[1]);
      const end = match[2].match(/\d{4}/) ? parseInt(match[2]) : new Date().getFullYear();
      totalYears += end - start;
    }
  }

  // Extract role-like phrases near year ranges
  const rolePatterns = [
    /(?:^|\n)\s*([A-Z][A-Za-z\s&,/]+(?:Analyst|Manager|Engineer|Director|Lead|Head|Specialist|Coordinator|Executive|Consultant|Associate|Officer))/gm,
  ];
  for (const pattern of rolePatterns) {
    let m;
    while ((m = pattern.exec(text)) !== null) {
      const role = m[1].trim();
      if (role.length < 60 && !roles.includes(role)) {
        roles.push(role);
      }
    }
  }

  return {
    totalYears: totalYears || null,
    roles,
  };
}

function extractEducation(text) {
  const degrees = [];
  const patterns = [
    /\b((?:B\.?(?:Sc|A|Eng|Tech)|M\.?(?:Sc|A|Eng|Tech|BA|Phil)|Ph\.?D|MBA|DBA|Bachelor|Master|Doctorate|Diploma|Certificate)\b[^.\n]{0,80})/gi,
  ];
  for (const pattern of patterns) {
    let m;
    while ((m = pattern.exec(text)) !== null) {
      const deg = m[1].trim();
      if (deg.length < 100) {
        degrees.push(deg);
      }
    }
  }
  return degrees;
}

function extractProfile(text) {
  const email = text.match(/[\w.-]+@[\w.-]+\.\w{2,}/);
  const phone = text.match(/(?:\+?\d{1,3}[\s-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/);
  const name = text.split(/\n/)[0]?.trim().substring(0, 60) || 'Unknown';

  return {
    name,
    email: email ? email[0] : null,
    phone: phone ? phone[0] : null,
  };
}

module.exports = { parseCVFromFile, analyzeCV };
