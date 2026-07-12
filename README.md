# 📄 ResearchMind — AI Research Paper Assistant

**Live Deployment:** https://researchmind-oml5.onrender.com/

An AI-powered academic research assistant built with **Python Flask** and **IBM watsonx.ai** (Granite models). Helps researchers and students with every stage of academic writing — from topic selection to final conclusions.

---

## ✨ Features

| Feature | Description |
|---|---|
| 💬 **AI Chat** | Conversational research assistant with context memory |
| 📋 **Outline Generator** | Structured paper outlines with sections & sub-sections |
| 📄 **Abstract Generator** | Structured 250-word abstracts (Background → Conclusion) |
| 📚 **Literature Review** | Thematic synthesis plan + key debates & seminal works |
| 🔍 **Research Gap Finder** | 5+ identified gaps + novel research question suggestions |
| 📝 **Paper Summarizer** | Structured/bullet/executive summaries from pasted text |
| 🏷️ **Keyword & Title Generator** | 8–12 keywords + 3 title options |
| 📖 **Citation Formatter** | APA, MLA, IEEE, and Chicago format with verification prompts |
| ✍️ **Introduction Drafter** | Full introduction draft with hook-to-roadmap structure |
| ✅ **Conclusion Refiner** | Findings summary, implications, limitations, future work |
| 🔬 **Methodology Guide** | Design, sampling, instruments, analysis, ethics |
| 📁 **Project Manager** | Save and organise AI outputs into named research projects |
| 🌙 **Dark / Light Mode** | Persisted per-browser preference |

---

## 🗂️ Project Structure

```
ResearchPaperAssistant/
├── app.py                  # Flask backend + watsonx.ai integration + AGENT_INSTRUCTIONS
├── templates/
│   └── index.html          # Full responsive single-page UI
├── static/
│   ├── css/
│   │   └── style.css       # Custom styles (dark & light themes)
│   └── js/
│       └── app.js          # Frontend logic (chat, tools, projects)
├── .env.example            # Environment variable template
├── .env                    # ← YOUR credentials (never commit this)
├── requirements.txt        # Python dependencies
└── README.md
```

---

## 🚀 Quick Start

### 1. Clone / Download the project

```bash
git clone <your-repo-url>
cd ResearchPaperAssistant
```

### 2. Create a Python virtual environment

```bash
python -m venv venv
# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure environment variables

```bash
cp .env.example .env
```

Open `.env` in a text editor and fill in your credentials:

```env
IBM_API_KEY=your_actual_ibm_cloud_api_key
WATSONX_PROJECT_ID=your_actual_project_id
WATSONX_URL=https://us-south.ml.cloud.ibm.com
WATSONX_MODEL_ID=ibm/granite-8b-code-instruct
FLASK_SECRET_KEY=a-long-random-secret-string-here
FLASK_ENV=development
```

### 5. Run the application

```bash
python app.py
```

Open your browser at **http://localhost:5000**

---

## 🔑 IBM watsonx.ai Configuration

### Step 1 — IBM Cloud API Key

1. Sign in to [IBM Cloud](https://cloud.ibm.com)
2. Navigate to **Manage → Access (IAM) → API keys**
3. Click **Create an IBM Cloud API key**
4. Copy and paste the key into `.env` as `IBM_API_KEY`

### Step 2 — Create a watsonx.ai Project

1. Go to [IBM watsonx.ai Studio](https://dataplatform.cloud.ibm.com)
2. Click **New project → Create an empty project**
3. Navigate to **Manage → General** and copy the **Project ID**
4. Paste into `.env` as `WATSONX_PROJECT_ID`
5. Ensure your API key's associated IBM Cloud account has at least **Viewer** access to this project

### Step 3 — Choose your Region URL

| Region | URL |
|---|---|
| Dallas (us-south) | `https://us-south.ml.cloud.ibm.com` |
| Frankfurt (eu-de) | `https://eu-de.ml.cloud.ibm.com` |
| Tokyo (jp-tok) | `https://jp-tok.ml.cloud.ibm.com` |
| London (eu-gb) | `https://eu-gb.ml.cloud.ibm.com` |

Set `WATSONX_URL` to the region where your project is provisioned.

### Step 4 — Choose a Granite Model

| Model ID | Notes |
|---|---|
| `ibm/granite-8b-code-instruct` | Recommended for this project if listed in your available models |
| `ibm/granite-4-h-small` | Compact and fast, but may hit free concurrency limits |
| `ibm/granite-13b-instruct-v2` | Strong instruction following where available |

Set `WATSONX_MODEL_ID` to one available in your region. Check the [watsonx.ai model catalog](https://dataplatform.cloud.ibm.com/docs/content/wsj/analyze-data/fm-models.html) for the latest list.

---

## 🛠️ Customising the Agent

All agent behaviour is controlled by the `AGENT_INSTRUCTIONS` dictionary at the top of [`app.py`](app.py). Edit these fields to customise:

| Field | Description |
|---|---|
| `name` | Agent display name shown in the UI |
| `tone` | Personality and communication style |
| `writing_style` | Academic writing conventions enforced |
| `supported_domains` | Research domains listed in tool dropdowns |
| `default_citation_style` | Fallback citation format |
| `ethics_rules` | Hard rules injected into every prompt |
| `plagiarism_warning` | Warning appended to all text-generation outputs |
| `response_format` | Markdown structure, length, and tone preferences |
| `limitations` | Honest limitations disclosed to users |

---

## 🔒 Security Notes

- ✅ **Never hardcode** credentials in source files
- ✅ The `.env` file is **not** tracked by Git (add it to `.gitignore`)
- ✅ Flask session cookies are `HttpOnly` and `SameSite=Lax`
- ✅ Project data is stored in **browser `localStorage`** — not on any server
- ✅ API keys are only read from environment variables via `python-dotenv`

Add `.env` to `.gitignore`:

```bash
echo ".env" >> .gitignore
```

---

## ⚠️ Error Reference

| Error | Likely Cause | Fix |
|---|---|---|
| `401 Unauthorized` | Invalid API key | Check `IBM_API_KEY` in `.env` |
| `403 Forbidden` | Wrong project access | Verify `WATSONX_PROJECT_ID` and IAM permissions |
| `404 Model not found` | Wrong model ID or region | Check `WATSONX_MODEL_ID` and `WATSONX_URL` |
| `400 model_no_support_for_function` | A base model is configured for the chat endpoint | Use an instruction/chat model available in your project, such as `ibm/granite-8b-code-instruct`, then restart Flask |
| `429 consumption_limit_reached` | IBM watsonx.ai plan/model concurrency limit reached | Wait for active requests to finish, avoid multiple simultaneous generations, switch to an available model, or upgrade the plan |
| `503 Service Unavailable` | Missing `.env` vars | Copy `.env.example` → `.env` and fill all fields |
| `Config issue` status badge | Placeholder values in `.env` | Replace all `your_*_here` values |

---

## 🚀 Deploying to Render (recommended)

Render is a cloud platform that can host this app for free. The project already includes
`Procfile`, `render.yaml`, and `runtime.txt` so everything is pre-configured.

### Step 1 — Push your code to GitHub

```bash
git init                          # if not already a git repo
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/<your-username>/ResearchPaperAssistant.git
git push -u origin main
```

> ⚠️ Make sure `.env` is in `.gitignore` (it already is). **Never push your real secrets.**

---

### Step 2 — Create a new Web Service on Render

1. Go to [https://render.com](https://render.com) and sign in (free tier is fine)
2. Click **New → Web Service**
3. Connect your GitHub account and select the `ResearchPaperAssistant` repository
4. Render auto-detects Python and reads `render.yaml` — leave all build settings as-is

| Setting | Value |
|---|---|
| **Environment** | Python |
| **Build Command** | `pip install -r requirements.txt` |
| **Start Command** | `gunicorn app:app --bind 0.0.0.0:$PORT --workers 2 --timeout 120 --log-level info` |
| **Health Check Path** | `/health` |

---

### Step 3 — Add environment variables in Render Dashboard

Go to your service → **Environment** tab → add these variables:

| Key | Value |
|---|---|
| `IBM_API_KEY` | Your IBM Cloud API key (keep secret) |
| `WATSONX_PROJECT_ID` | Your watsonx.ai project ID |
| `WATSONX_URL` | `https://us-south.ml.cloud.ibm.com` (or your region) |
| `WATSONX_MODEL_ID` | `ibm/granite-4-h-small` |
| `FLASK_SECRET_KEY` | Any long random string (use Render's **Generate** button) |
| `FLASK_ENV` | `production` |

> Do **not** set `PORT` — Render injects it automatically.

---

### Step 4 — Deploy

Click **Create Web Service**. Render will:
1. Pull your code from GitHub
2. Run `pip install -r requirements.txt`
3. Start gunicorn
4. Assign a public URL like `https://researchmind-oml5.onrender.com`

**Verify it works:** open `https://<your-app>.onrender.com/health` — you should see:

```json
{ "status": "ok", "model": "ibm/granite-4-h-small", "missing_env": [] }
```

---

### Render Free Tier Notes

| Limitation | Detail |
|---|---|
| **Sleep after inactivity** | Free services spin down after ~15 min of no traffic; first request after sleep takes ~30 s to wake up |
| **512 MB RAM** | Enough for this app; the model runs on IBM's servers, not here |
| **750 hrs/month** | Sufficient for one always-on service |
| **No persistent disk** | Session data is stored in browser `localStorage` (not affected) |

To avoid cold starts, upgrade to the **Starter** plan ($7/month) which keeps the service always-on.

---

### Alternative: Docker

```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 5000
CMD ["gunicorn", "app:app", "--bind", "0.0.0.0:5000", "--workers", "2", "--timeout", "120"]
```

```bash
docker build -t researchmind .
docker run -p 5000:5000 --env-file .env researchmind
```

### Alternative: IBM Code Engine

```bash
ibmcloud login --apikey $IBM_API_KEY
ibmcloud ce project create --name researchmind
ibmcloud ce application create \
  --name researchmind \
  --image icr.io/<namespace>/researchmind:latest \
  --env-from-secret researchmind-secrets \
  --port 5000
```

---

## 📋 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Main application UI |
| `GET` | `/health` | API/config health check |
| `POST` | `/api/chat` | General research chat |
| `POST` | `/api/outline` | Paper outline generation |
| `POST` | `/api/abstract` | Abstract writing |
| `POST` | `/api/literature-review` | Literature review plan |
| `POST` | `/api/research-gap` | Research gap identification |
| `POST` | `/api/summarize` | Paper summarization |
| `POST` | `/api/keywords` | Keyword & title extraction |
| `POST` | `/api/citation` | Citation formatting |
| `POST` | `/api/introduction` | Introduction drafting |
| `POST` | `/api/conclusion` | Conclusion writing |
| `POST` | `/api/methodology` | Methodology guidance |
| `POST` | `/api/history/save` | Save session history |
| `GET` | `/api/history/load` | Load session history |

---

## 📝 Academic Integrity

This tool is designed to **assist** researchers, not replace original thought.

- All AI-generated text should be **rewritten in your own voice**
- **Verify all citations** against original sources before submission
- Run final drafts through your institution's **plagiarism checker**
- Consult your supervisor and follow your institution's **AI use policy**

---

## 📄 License

MIT License — see `LICENSE` file for details.

---

*Built with ❤️ using IBM watsonx.ai + Python Flask*
