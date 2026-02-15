# Job Search Assistant

CV-based job matching web service that scrapes UK job boards, analyzes your resume, and ranks the top 20 matching positions.

## Features

- **Drag-and-drop CV upload** (PDF parsing with skill extraction)
- **Multi-board scraping** (Reed, LinkedIn, Totaljobs, Adzuna)
- **Smart matching algorithm** (weighted scoring with TF-IDF similarity)
- **Real-time progress** (Server-Sent Events streaming)
- **Interactive dashboard** (filters, sorting, expandable details)
- **Ready to deploy** (Dockerfile + render.yaml for free hosting)

## Local Development

```bash
# Install dependencies
npm install

# Start the server
npm start

# Open browser
open http://localhost:3000
```

## Deployment

### Render.com (Recommended - Free)

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) and sign up
3. Click "New +" → "Web Service"
4. Connect your GitHub repo
5. Render auto-detects `render.yaml` and deploys
6. Your app will be live at `https://your-app.onrender.com`

**Note:** Free tier sleeps after 15 min of inactivity (30-60s cold start on first request).

### Railway.app (Alternative - Free)

1. Push to GitHub
2. Go to [railway.app](https://railway.app)
3. "New Project" → "Deploy from GitHub repo"
4. Select your repo → deploys automatically
5. Live at `https://your-app.up.railway.app`

### Fly.io (Alternative)

```bash
# Install flyctl
curl -L https://fly.io/install.sh | sh

# Deploy
fly launch
fly deploy
```

## How It Works

1. **Upload CV** - Drop your PDF resume (supports multiple formats)
2. **Configure** - Set target job titles and location (default: Data Analyst, London)
3. **Scan** - Scrapes 4 job boards in parallel (~60-90 seconds)
4. **Results** - View top 20 matches ranked by compatibility score

### Matching Algorithm

Jobs are scored 0-100% based on:
- **Title match (30%)** - Does the role match your target?
- **Skills match (35%)** - CV skills found in job description
- **Description similarity (20%)** - TF-IDF text similarity
- **Location match (10%)** - London/Remote preference
- **Recency bonus (5%)** - Recently posted jobs

### Job Sources

| Source | Method | Pagination | Status |
|--------|--------|------------|--------|
| **Reed** | HTTP + Cheerio | 3 pages (~75 jobs) | ✅ Reliable |
| **LinkedIn** | Guest API | 3 pages (~75 jobs) | ✅ Works |
| **Totaljobs** | HTTP + Cheerio | 3 pages (~75 jobs) | ⚠️ Sometimes blocks |
| **Adzuna** | REST API | 2 pages (~100 jobs) | 🔑 Needs API key |

**Total:** ~150-250 jobs per scan (depending on availability)

## Configuration

Edit `src/config.js` to customize:

```javascript
TARGET_ROLES: ['Data Analyst', 'Performance Marketing Manager'],
LOCATION: 'London',
MATCHING: {
  topResults: 20,  // Number of results to show
  minScore: 30,    // Minimum match score threshold
  weights: {       // Adjust scoring weights
    title: 30,
    skills: 35,
    description: 20,
    location: 10,
    recency: 5,
  }
}
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Upload page UI |
| `/api/upload` | POST | Upload CV (multipart/form-data) |
| `/api/scan` | GET | Start scan (SSE stream) |
| `/api/status` | GET | Check if CV uploaded / scan running |
| `/results` | GET | View latest dashboard |
| `/api/results` | GET | Get results as JSON |

## Troubleshooting

**"No jobs scraped"**
- Some sites have anti-bot measures (Totaljobs, Adzuna)
- Try running scan again - works on retry
- LinkedIn and Reed are most reliable

**"Low match scores"**
- Make sure your CV has clear skills listed
- Use industry-standard skill names (SQL, Python, Tableau, etc.)
- Check that target roles match your experience

**Adzuna API**
- Sign up at https://developer.adzuna.com for free API key
- Set environment variables:
  ```bash
  export ADZUNA_APP_ID=your_id
  export ADZUNA_APP_KEY=your_key
  ```

## Tech Stack

- **Backend:** Node.js + Express
- **Scraping:** Axios + Cheerio (HTTP parsing)
- **CV Parsing:** pdf-parse
- **Matching:** Natural (TF-IDF, NLP)
- **Frontend:** Vanilla JS (no frameworks)
- **Deployment:** Docker + render.yaml

## License

MIT
