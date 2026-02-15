const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { runScan } = require('./scanner');
const { generateDashboardHTML } = require('./dashboard');
const config = require('./config');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure upload dir exists
const uploadDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

// Multer setup for CV upload
const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `cv-${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are accepted'));
    }
  },
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Track active scan state
let scanInProgress = false;
let lastScanResult = null;

// ─── Home page ──────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.send(getHomePage());
});

// ─── Upload CV ──────────────────────────────────────────────────
app.post('/api/upload', upload.single('cv'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No PDF file uploaded' });
  }
  res.json({
    ok: true,
    filename: req.file.originalname,
    path: req.file.path,
    size: req.file.size,
  });
});

// ─── Run scan (SSE stream for live progress) ────────────────────
app.get('/api/scan', async (req, res) => {
  if (scanInProgress) {
    return res.status(409).json({ error: 'A scan is already in progress' });
  }

  // Find the latest uploaded CV
  const files = fs.readdirSync(uploadDir)
    .filter(f => f.toLowerCase().endsWith('.pdf'))
    .sort((a, b) => {
      const sa = fs.statSync(path.join(uploadDir, a)).mtimeMs;
      const sb = fs.statSync(path.join(uploadDir, b)).mtimeMs;
      return sb - sa;
    });

  if (files.length === 0) {
    return res.status(400).json({ error: 'No CV uploaded. Please upload a PDF first.' });
  }

  const cvPath = path.join(uploadDir, files[0]);

  // Parse optional query params
  const roles = req.query.roles
    ? req.query.roles.split(',').map(r => r.trim()).filter(Boolean)
    : config.TARGET_ROLES;
  const location = req.query.location || config.LOCATION;

  // Set up SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  scanInProgress = true;
  send('status', { stage: 'start', message: 'Scan started' });

  try {
    const result = await runScan(cvPath, { roles, location }, (stage, message) => {
      send('progress', { stage, message });
    });

    lastScanResult = result;

    // Generate HTML dashboard
    const html = generateDashboardHTML(result.rankedJobs, result.cvData, result.stats);

    send('complete', {
      jobCount: result.rankedJobs.length,
      totalScraped: result.stats.totalScraped,
      sourcesUsed: result.stats.sourcesUsed,
      bestScore: result.rankedJobs.length > 0 ? result.rankedJobs[0].score : 0,
    });

    // Store dashboard for /results endpoint
    const outputDir = path.join(__dirname, '..', 'outputs');
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, 'latest.html'), html, 'utf8');

  } catch (err) {
    send('error', { message: err.message });
  } finally {
    scanInProgress = false;
    res.end();
  }
});

// ─── Get latest results ─────────────────────────────────────────
app.get('/results', (req, res) => {
  const htmlPath = path.join(__dirname, '..', 'outputs', 'latest.html');
  if (fs.existsSync(htmlPath)) {
    res.sendFile(htmlPath);
  } else {
    res.redirect('/');
  }
});

// ─── API: get results as JSON ───────────────────────────────────
app.get('/api/results', (req, res) => {
  if (!lastScanResult) {
    return res.status(404).json({ error: 'No scan results available. Run a scan first.' });
  }
  res.json({
    jobs: lastScanResult.rankedJobs,
    stats: lastScanResult.stats,
    cvSkills: lastScanResult.cvData.skills.slice(0, 20).map(s => s.name),
  });
});

// ─── Status check ───────────────────────────────────────────────
app.get('/api/status', (req, res) => {
  res.json({
    scanning: scanInProgress,
    hasResults: !!lastScanResult,
    hasCv: fs.readdirSync(uploadDir).some(f => f.endsWith('.pdf')),
  });
});

// ─── Error handler ──────────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Job Matcher running at http://localhost:${PORT}`);
});


// ─── Embedded frontend ─────────────────────────────────────────

function getHomePage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Job Matcher</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f0f2f5; color: #1a1a2e; min-height: 100vh; }
.app { max-width: 680px; margin: 0 auto; padding: 40px 20px; }
.logo { text-align: center; margin-bottom: 32px; }
.logo h1 { font-size: 32px; font-weight: 700; }
.logo h1 span { color: #2563eb; }
.logo p { color: #888; font-size: 14px; margin-top: 4px; }

.card { background: #fff; border-radius: 12px; padding: 28px; box-shadow: 0 1px 4px rgba(0,0,0,.08); margin-bottom: 20px; }
.card h2 { font-size: 16px; font-weight: 600; margin-bottom: 16px; color: #333; }

/* Upload area */
.upload-zone { border: 2px dashed #d1d5db; border-radius: 10px; padding: 32px; text-align: center; cursor: pointer; transition: all .2s; position: relative; }
.upload-zone:hover, .upload-zone.dragover { border-color: #2563eb; background: #f8faff; }
.upload-zone input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.upload-zone .icon { font-size: 36px; margin-bottom: 8px; display: block; }
.upload-zone .label { font-size: 14px; color: #666; }
.upload-zone .label strong { color: #2563eb; }
.upload-zone .file-info { margin-top: 8px; font-size: 13px; color: #10b981; font-weight: 500; display: none; }
.upload-zone.has-file { border-color: #10b981; background: #f0fdf4; }
.upload-zone.has-file .file-info { display: block; }

/* Settings */
.field { margin-bottom: 14px; }
.field label { display: block; font-size: 13px; font-weight: 500; color: #555; margin-bottom: 4px; }
.field input, .field select { width: 100%; padding: 8px 12px; border: 1px solid #ddd; border-radius: 8px; font-size: 14px; background: #fff; }
.field input:focus, .field select:focus { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.1); }
.field .hint { font-size: 11px; color: #999; margin-top: 3px; }

/* Scan button */
.scan-btn { width: 100%; padding: 14px; border: none; border-radius: 10px; background: #2563eb; color: #fff; font-size: 16px; font-weight: 600; cursor: pointer; transition: all .2s; }
.scan-btn:hover:not(:disabled) { background: #1d4ed8; }
.scan-btn:disabled { background: #94a3b8; cursor: not-allowed; }

/* Progress */
.progress-panel { display: none; }
.progress-panel.active { display: block; }
.progress-bar-outer { height: 6px; background: #e5e7eb; border-radius: 3px; overflow: hidden; margin-bottom: 12px; }
.progress-bar-inner { height: 100%; background: #2563eb; border-radius: 3px; transition: width .3s; width: 0%; }
.progress-log { max-height: 200px; overflow-y: auto; font-family: 'SF Mono', Monaco, monospace; font-size: 12px; line-height: 1.7; color: #555; background: #f9fafb; padding: 12px; border-radius: 8px; }
.progress-log .entry { padding: 1px 0; }
.progress-log .entry.error { color: #dc2626; }
.progress-log .entry.done { color: #10b981; font-weight: 500; }

/* Results link */
.result-link { display: block; text-align: center; margin-top: 16px; padding: 12px; background: #10b981; color: #fff; border-radius: 10px; text-decoration: none; font-weight: 600; font-size: 15px; transition: background .2s; }
.result-link:hover { background: #059669; }

.footer { text-align: center; margin-top: 32px; font-size: 12px; color: #bbb; }
</style>
</head>
<body>
<div class="app">
  <div class="logo">
    <h1>Job <span>Matcher</span></h1>
    <p>Upload your CV, scan job boards, get your top 20 matches</p>
  </div>

  <div class="card">
    <h2>1. Upload your CV</h2>
    <div class="upload-zone" id="uploadZone">
      <input type="file" id="fileInput" accept=".pdf">
      <span class="icon">&#128196;</span>
      <div class="label">Drop your <strong>PDF resume</strong> here or click to browse</div>
      <div class="file-info" id="fileInfo"></div>
    </div>
  </div>

  <div class="card">
    <h2>2. Configure search</h2>
    <div class="field">
      <label>Job titles (comma separated)</label>
      <input type="text" id="rolesInput" value="Data Analyst, Performance Marketing Manager">
      <div class="hint">e.g. Data Analyst, Marketing Manager, Product Analyst</div>
    </div>
    <div class="field">
      <label>Location</label>
      <input type="text" id="locationInput" value="London">
    </div>
  </div>

  <div class="card">
    <h2>3. Scan job boards</h2>
    <p style="font-size:13px;color:#888;margin-bottom:14px;">Searches Reed, LinkedIn, Totaljobs, and Adzuna for your roles. Results ranked by CV match.</p>
    <button class="scan-btn" id="scanBtn" disabled>Upload CV first</button>

    <div class="progress-panel" id="progressPanel">
      <div class="progress-bar-outer"><div class="progress-bar-inner" id="progressBar"></div></div>
      <div class="progress-log" id="progressLog"></div>
    </div>

    <a class="result-link" id="resultLink" href="/results" target="_blank" style="display:none;">View your top 20 matches &rarr;</a>
  </div>

  <div class="footer">
    Scrapes public job listings. No login required. Your CV stays on the server only during the session.
  </div>
</div>

<script>
const fileInput = document.getElementById('fileInput');
const uploadZone = document.getElementById('uploadZone');
const fileInfo = document.getElementById('fileInfo');
const scanBtn = document.getElementById('scanBtn');
const progressPanel = document.getElementById('progressPanel');
const progressBar = document.getElementById('progressBar');
const progressLog = document.getElementById('progressLog');
const resultLink = document.getElementById('resultLink');
let cvUploaded = false;

// Check if CV already exists
fetch('/api/status').then(r=>r.json()).then(s => {
  if (s.hasCv) {
    cvUploaded = true;
    uploadZone.classList.add('has-file');
    fileInfo.textContent = 'Previous CV found on server';
    fileInfo.style.display = 'block';
    scanBtn.disabled = false;
    scanBtn.textContent = 'Start scanning';
  }
  if (s.hasResults) {
    resultLink.style.display = 'block';
    resultLink.textContent = 'View previous results \\u2192';
  }
});

// Drag & drop
uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) {
    fileInput.files = e.dataTransfer.files;
    handleFile(e.dataTransfer.files[0]);
  }
});

fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) handleFile(fileInput.files[0]);
});

async function handleFile(file) {
  if (file.type !== 'application/pdf') {
    alert('Please upload a PDF file');
    return;
  }
  fileInfo.textContent = 'Uploading ' + file.name + '...';
  fileInfo.style.display = 'block';
  uploadZone.classList.add('has-file');

  const fd = new FormData();
  fd.append('cv', file);
  try {
    const resp = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await resp.json();
    if (data.ok) {
      fileInfo.textContent = file.name + ' (' + (file.size/1024).toFixed(0) + ' KB) uploaded';
      cvUploaded = true;
      scanBtn.disabled = false;
      scanBtn.textContent = 'Start scanning';
    } else {
      fileInfo.textContent = 'Upload failed: ' + (data.error || 'unknown error');
      uploadZone.classList.remove('has-file');
    }
  } catch (err) {
    fileInfo.textContent = 'Upload failed: ' + err.message;
    uploadZone.classList.remove('has-file');
  }
}

scanBtn.addEventListener('click', startScan);

function startScan() {
  if (!cvUploaded) return;
  scanBtn.disabled = true;
  scanBtn.textContent = 'Scanning...';
  resultLink.style.display = 'none';
  progressPanel.classList.add('active');
  progressLog.innerHTML = '';
  progressBar.style.width = '5%';

  const roles = document.getElementById('rolesInput').value.trim();
  const location = document.getElementById('locationInput').value.trim();
  const params = new URLSearchParams();
  if (roles) params.set('roles', roles);
  if (location) params.set('location', location);

  const evtSource = new EventSource('/api/scan?' + params.toString());
  let step = 0;
  const totalSteps = 8;

  evtSource.addEventListener('progress', e => {
    const d = JSON.parse(e.data);
    addLog(d.message);
    step++;
    progressBar.style.width = Math.min(90, (step / totalSteps) * 90) + '%';
  });

  evtSource.addEventListener('complete', e => {
    const d = JSON.parse(e.data);
    progressBar.style.width = '100%';
    addLog('Done! Found ' + d.jobCount + ' matches from ' + d.totalScraped + ' scraped jobs (best: ' + d.bestScore + '%)', 'done');
    scanBtn.textContent = 'Scan again';
    scanBtn.disabled = false;
    resultLink.style.display = 'block';
    resultLink.textContent = 'View your top ' + d.jobCount + ' matches \\u2192';
    evtSource.close();
  });

  evtSource.addEventListener('error', e => {
    try {
      const d = JSON.parse(e.data);
      addLog('Error: ' + d.message, 'error');
    } catch {
      addLog('Connection lost', 'error');
    }
    scanBtn.textContent = 'Retry scan';
    scanBtn.disabled = false;
    evtSource.close();
  });

  evtSource.onerror = () => {
    scanBtn.textContent = 'Retry scan';
    scanBtn.disabled = false;
    evtSource.close();
  };
}

function addLog(msg, cls) {
  const div = document.createElement('div');
  div.className = 'entry' + (cls ? ' ' + cls : '');
  div.textContent = msg;
  progressLog.appendChild(div);
  progressLog.scrollTop = progressLog.scrollHeight;
}
</script>
</body>
</html>`;
}
