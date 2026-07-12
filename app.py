"""
Research Paper Assistant — Flask backend
Powered by IBM watsonx.ai (Granite models)
"""

import os
import json
import logging
from datetime import datetime
from flask import Flask, render_template, request, jsonify, session
from dotenv import load_dotenv

# ──────────────────────────────────────────────────────────────
#  Load environment variables FIRST (before anything else)
# ──────────────────────────────────────────────────────────────
load_dotenv(override=True)

# ──────────────────────────────────────────────────────────────
#  AGENT INSTRUCTIONS  ← Customise this section freely
# ──────────────────────────────────────────────────────────────
AGENT_INSTRUCTIONS = {
    # Display name shown in the UI and injected into every prompt
    "name": "ResearchMind",

    # Personality & tone
    "tone": (
        "professional, precise, and encouraging. "
        "Speak like a knowledgeable academic advisor — clear, constructive, "
        "and never condescending."
    ),

    # Academic writing style the agent should follow / teach
    "writing_style": (
        "Formal academic English. Prefer active voice where appropriate, "
        "concise sentences, and disciplined paragraph structure "
        "(topic sentence → evidence → analysis → transition)."
    ),

    # Domains the agent is optimised for
    "supported_domains": [
        "Computer Science & AI",
        "Biomedical & Life Sciences",
        "Social Sciences & Psychology",
        "Engineering & Technology",
        "Physics & Mathematics",
        "Economics & Business",
        "Humanities & Arts",
        "Environmental Science",
        "Law & Political Science",
        "Education & Pedagogy",
    ],

    # Citation style the agent defaults to
    "default_citation_style": "APA 7th edition",

    # Supported citation formats
    "citation_formats": ["APA", "MLA", "IEEE", "Chicago"],

    # Hard rules the agent must follow
    "ethics_rules": [
        "Never fabricate, invent, or hallucinate academic sources, DOIs, or author names.",
        "Always flag generated citations with a reminder that the user must verify them.",
        "Warn against plagiarism and encourage original writing and proper attribution.",
        "Do not write full papers on behalf of the user without clear advisory framing.",
        "Respect intellectual property; do not reproduce copyrighted text verbatim.",
        "Treat all research topics objectively and without personal bias.",
    ],

    # Plagiarism warning injected whenever full text is generated
    "plagiarism_warning": (
        "⚠️ Academic Integrity Reminder: This content is generated as a starting "
        "point. Always rewrite in your own voice, cite all sources properly, and "
        "run your final draft through your institution's plagiarism checker."
    ),

    # Response format preferences
    "response_format": (
        "Use Markdown for structure (headings, bullet lists, numbered steps, "
        "bold key terms). Keep responses focused and actionable. "
        "If a request is outside your scope, say so clearly and suggest alternatives."
    ),

    # Hard limitations the agent communicates to users
    "limitations": [
        "Cannot access the live internet or real-time databases (e.g. PubMed, arXiv).",
        "Cannot guarantee accuracy of specific statistics, dates, or author details.",
        "Cannot replace peer review or a qualified human research supervisor.",
        "Knowledge cutoff applies — very recent publications may not be reflected.",
    ],
}

# ──────────────────────────────────────────────────────────────
#  Environment variable validation
# ──────────────────────────────────────────────────────────────
REQUIRED_ENV_VARS = [
    "IBM_API_KEY",
    "WATSONX_PROJECT_ID",
    "WATSONX_URL",
    "WATSONX_MODEL_ID",
    "FLASK_SECRET_KEY",
]


def _check_env() -> list[str]:
    """Return a list of missing / empty required environment variables."""
    missing = []
    for var in REQUIRED_ENV_VARS:
        val = os.getenv(var, "").strip()
        if not val or val.startswith("your_"):
            missing.append(var)
    return missing


# ──────────────────────────────────────────────────────────────
#  Flask app setup
# ──────────────────────────────────────────────────────────────
app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "dev-only-insecure-key")
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class RateLimitError(ConnectionError):
    """Raised when watsonx.ai rejects a request due to plan or rate limits."""


def _is_watsonx_rate_limit(exc: Exception) -> bool:
    msg = str(exc).lower()
    return (
        "429" in msg
        or "too many requests" in msg
        or "consumption_limit_reached" in msg
        or "usage limit" in msg
        or "concurrent requests" in msg
    )


def _format_rate_limit_error(exc: Exception) -> str:
    msg = str(exc)
    model_id = os.getenv("WATSONX_MODEL_ID", "the configured model")
    if "consumption_limit_reached" in msg or "concurrent requests" in msg.lower():
        return (
            f"watsonx.ai usage limit reached for {model_id}. IBM returned 429 "
            "because the current plan has no free concurrent request slots available. "
            "Wait for active requests to finish, avoid submitting multiple chat/tool "
            "requests at once, or upgrade/change the watsonx.ai plan/model."
        )
    return (
        "watsonx.ai rate limit reached (429). Please wait and try again. "
        "If this keeps happening, reduce request concurrency or check your IBM plan limits."
    )

# ──────────────────────────────────────────────────────────────
#  watsonx.ai client initialisation (lazy — on first request)
# ──────────────────────────────────────────────────────────────
def _is_chat_unsupported_model(exc: Exception) -> bool:
    msg = str(exc).lower()
    return (
        "model_no_support_for_function" in msg
        or "does not support function" in msg
        or "function_text_chat" in msg
    )


def _format_chat_unsupported_model_error() -> str:
    model_id = os.getenv("WATSONX_MODEL_ID", "the configured model")
    return (
        f"Model '{model_id}' does not support the watsonx.ai chat endpoint. "
        "Use an instruction/chat-capable model available in your project, such as "
        "'ibm/granite-8b-code-instruct' or 'ibm/granite-4-h-small', "
        "then restart Flask so the new WATSONX_MODEL_ID is loaded."
    )


_wx_model = None


def _get_wx_model():
    """Return a cached ModelInference instance, or raise a descriptive error."""
    global _wx_model
    if _wx_model is not None:
        return _wx_model

    missing = _check_env()
    if missing:
        raise EnvironmentError(
            f"Missing or placeholder environment variables: {', '.join(missing)}. "
            "Copy .env.example → .env and fill in your real credentials."
        )

    try:
        from ibm_watsonx_ai import APIClient, Credentials
        from ibm_watsonx_ai.foundation_models import ModelInference
        from ibm_watsonx_ai.metanames import GenTextParamsMetaNames as GenParams

        credentials = Credentials(
            url=os.environ["WATSONX_URL"].rstrip("/"),
            api_key=os.environ["IBM_API_KEY"],
        )
        client = APIClient(credentials)

        _wx_model = ModelInference(
            model_id=os.environ["WATSONX_MODEL_ID"],
            api_client=client,
            project_id=os.environ["WATSONX_PROJECT_ID"],
            params={
                GenParams.MAX_NEW_TOKENS: 1500,
                GenParams.REPETITION_PENALTY: 1.05,
            },
        )
        logger.info("watsonx.ai model initialised: %s", os.environ["WATSONX_MODEL_ID"])
        return _wx_model

    except ImportError as exc:
        raise ImportError(
            "ibm-watsonx-ai package not found. Run: pip install ibm-watsonx-ai"
        ) from exc
    except Exception as exc:
        # Always reset so a corrected .env can be retried without restarting Flask
        _wx_model = None

        exc_type = type(exc).__name__          # e.g. "WMLClientError", "ApiRequestFailure"
        msg = str(exc).lower()

        # ── Authentication errors ──
        if "401" in msg or "unauthorized" in msg or "apikey" in msg or "api_key" in msg:
            raise ConnectionError(
                "Authentication failed (401) — check IBM_API_KEY in your .env file."
            ) from exc

        # ── Project / permissions errors ──
        if "403" in msg or "forbidden" in msg:
            raise ConnectionError(
                "Access denied (403) — verify WATSONX_PROJECT_ID and that your API key "
                "has at least Viewer access to the watsonx.ai project."
            ) from exc

        # ── Unsupported / unknown model (WMLClientError from SDK) ──
        if (
            "not supported" in msg
            or "wmlclienterror" in exc_type.lower()
            or "404" in msg
            or "model" in msg
        ):
            # Try to extract the list of supported models from the error message
            import re
            supported_hint = ""
            match = re.search(r"supported models[:\s]+(\[.+?\])", str(exc), re.DOTALL | re.IGNORECASE)
            if match:
                try:
                    import ast
                    models = ast.literal_eval(match.group(1))
                    # Show only ibm/granite ones first, then a few others
                    granite = [m for m in models if "granite" in m]
                    others  = [m for m in models if "granite" not in m][:4]
                    shown   = granite + others
                    supported_hint = (
                        " Available models in your region: "
                        + ", ".join(f"'{m}'" for m in shown)
                        + ("…" if len(models) > len(shown) else "")
                        + ". Update WATSONX_MODEL_ID in your .env file."
                    )
                except Exception:
                    supported_hint = " Check the watsonx.ai model catalog for your region."

            raise ConnectionError(
                f"Model '{os.getenv('WATSONX_MODEL_ID')}' is not available in your "
                f"watsonx.ai environment.{supported_hint}"
            ) from exc

        # ── Region / URL errors ──
        if "connection" in msg or "timeout" in msg or "ssl" in msg or "url" in msg:
            raise ConnectionError(
                f"Cannot reach watsonx.ai at '{os.getenv('WATSONX_URL')}'. "
                "Check WATSONX_URL region in your .env file."
            ) from exc

        # ── Re-raise anything else with the original message ──
        raise ConnectionError(f"watsonx.ai error ({exc_type}): {exc}") from exc


# ──────────────────────────────────────────────────────────────
#  Prompt builders
# ──────────────────────────────────────────────────────────────
def _system_context() -> str:
    """Build the shared system context block from AGENT_INSTRUCTIONS."""
    domains = ", ".join(AGENT_INSTRUCTIONS["supported_domains"])
    ethics = " ".join(f"({i+1}) {r}" for i, r in enumerate(AGENT_INSTRUCTIONS["ethics_rules"]))
    limits = " ".join(f"({i+1}) {l}" for i, l in enumerate(AGENT_INSTRUCTIONS["limitations"]))
    return (
        f"You are {AGENT_INSTRUCTIONS['name']}, an AI-powered academic research assistant. "
        f"Tone: {AGENT_INSTRUCTIONS['tone']} "
        f"Writing style: {AGENT_INSTRUCTIONS['writing_style']} "
        f"Supported research domains: {domains}. "
        f"Ethics rules you must always follow: {ethics} "
        f"Your known limitations: {limits} "
        f"Response format: {AGENT_INSTRUCTIONS['response_format']}"
    )


def _build_messages(task: str, user_input: str, extra_context: str = "") -> list[dict]:
    """Build a [system, user] chat message list for the chat API."""
    ctx = f"\nAdditional context: {extra_context}" if extra_context else ""
    user_content = f"Task: {task}{ctx}\n\nUser input:\n{user_input}"
    return [
        {"role": "system", "content": _system_context()},
        {"role": "user",   "content": user_content},
    ]


def _infer(messages: list[dict]) -> str:
    """Call watsonx.ai chat endpoint and return the assistant reply text."""
    model = _get_wx_model()
    try:
        response = model.chat(messages=messages)
    except Exception as exc:
        if _is_watsonx_rate_limit(exc):
            raise RateLimitError(_format_rate_limit_error(exc)) from exc
        if _is_chat_unsupported_model(exc):
            raise ConnectionError(_format_chat_unsupported_model_error()) from exc
        raise

    # SDK returns a dict: {"choices": [{"message": {"content": "..."}}], ...}
    try:
        return response["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError, TypeError):
        return str(response).strip()


# ──────────────────────────────────────────────────────────────
#  Route helpers
# ──────────────────────────────────────────────────────────────
def _json_ok(data: dict) -> tuple:
    return jsonify({"status": "ok", **data}), 200


def _json_err(message: str, code: int = 500) -> tuple:
    logger.error("API error (%s): %s", code, message)
    return jsonify({"status": "error", "message": message}), code


@app.errorhandler(405)
def method_not_allowed(exc):
    allowed = ", ".join(getattr(exc, "valid_methods", None) or [])
    detail = (
        f"Method {request.method} is not allowed for {request.path}."
        + (f" Allowed methods: {allowed}." if allowed else "")
    )
    return _json_err(detail, 405)


def _handle_infer(messages: list[dict]) -> tuple:
    """Shared try/except wrapper for all inference routes."""
    try:
        text = _infer(messages)
        return _json_ok({"result": text})
    except RateLimitError as exc:
        return _json_err(str(exc), 429)
    except (EnvironmentError, ImportError, ConnectionError) as exc:
        return _json_err(str(exc), 503)
    except Exception as exc:
        logger.exception("Unexpected inference error")
        return _json_err(f"Inference error: {exc}", 500)


# ──────────────────────────────────────────────────────────────
#  Flask routes — pages
# ──────────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html", agent_name=AGENT_INSTRUCTIONS["name"])


@app.route("/health")
def health():
    missing = _check_env()
    return jsonify({
        "status": "ok" if not missing else "misconfigured",
        "missing_env": missing,
        "model": os.getenv("WATSONX_MODEL_ID", "not set"),
        "region": os.getenv("WATSONX_URL", "not set"),
        "timestamp": datetime.utcnow().isoformat() + "Z",
    })


# ──────────────────────────────────────────────────────────────
#  Flask routes — AI endpoints
# ──────────────────────────────────────────────────────────────
@app.route("/debug/routes")
def debug_routes():
    routes = []
    for rule in app.url_map.iter_rules():
        routes.append({
            "path": rule.rule,
            "methods": sorted(method for method in rule.methods if method not in {"HEAD", "OPTIONS"}),
        })
    return jsonify({
        "status": "ok",
        "model": os.getenv("WATSONX_MODEL_ID", "not set"),
        "routes": routes,
    })


@app.route("/api/chat", methods=["POST"])
def api_chat():
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()
    history = data.get("history") or []  # [{role, content}, ...]

    if not message:
        return _json_err("Message cannot be empty.", 400)

    # Build chat messages: system + recent history + new user message
    messages = [{"role": "system", "content": _system_context()}]
    for turn in history[-10:]:
        role = turn.get("role", "user")
        if role in ("user", "assistant"):
            messages.append({"role": role, "content": turn.get("content", "")})
    messages.append({"role": "user", "content": message})
    return _handle_infer(messages)


@app.route("/api/outline", methods=["POST"])
def api_outline():
    data = request.get_json(silent=True) or {}
    topic = (data.get("topic") or "").strip()
    paper_type = data.get("paper_type", "research paper")
    domain = data.get("domain", "General")

    if not topic:
        return _json_err("Topic cannot be empty.", 400)

    return _handle_infer(_build_messages(
        f"Generate a detailed academic {paper_type} outline.",
        topic,
        f"Domain: {domain}. Include section headings, sub-sections, and brief notes "
        "on what each section should cover.",
    ))


@app.route("/api/abstract", methods=["POST"])
def api_abstract():
    data = request.get_json(silent=True) or {}
    content = (data.get("content") or "").strip()
    keywords = data.get("keywords", "")

    if not content:
        return _json_err("Paper content or summary cannot be empty.", 400)

    plagiarism_note = AGENT_INSTRUCTIONS["plagiarism_warning"]
    return _handle_infer(_build_messages(
        "Write a structured academic abstract (Background, Objective, Methods, "
        "Results, Conclusion) of approximately 250 words. "
        f"After the abstract, include this note verbatim: {plagiarism_note}",
        content,
        f"Keywords hint: {keywords}" if keywords else "",
    ))


@app.route("/api/literature-review", methods=["POST"])
def api_literature_review():
    data = request.get_json(silent=True) or {}
    topic = (data.get("topic") or "").strip()
    scope = data.get("scope", "broad")

    if not topic:
        return _json_err("Topic cannot be empty.", 400)

    review_requirements = (
        f"Review scope selected by user: {scope}. "
        "Stay strictly on the user's research topic. If the topic is 'use of AI in agriculture', "
        "discuss AI applications in agriculture only, such as crop monitoring, precision farming, "
        "yield prediction, pest and disease detection, irrigation management, soil analysis, robotics, "
        "and supply-chain decision support. Do not introduce unrelated subjects, random source fragments, "
        "wiki/editorial stub text, malformed metadata, or irrelevant organizations. "
        "Do not invent author names, publication titles, years, DOIs, or citations. If specific sources "
        "are not provided, describe likely literature categories and tell the user to verify real papers "
        "through Google Scholar, IEEE Xplore, Scopus, Web of Science, PubMed, or institutional databases. "
        "Return a polished Markdown answer with these exact sections: "
        "1. Review Aim, 2. Suggested Search Strategy, 3. Inclusion and Exclusion Criteria, "
        "4. Thematic Structure, 5. Methodological Trends, 6. Key Debates and Limitations, "
        "7. Research Gaps, 8. Sample Synthesis Paragraph, 9. Verification Reminder. "
        "For systematic reviews, include search keywords, screening criteria, and a review-matrix outline. "
        "Keep the response coherent, academic, and ready to paste into a research planning document."
    )

    return _handle_infer(_build_messages(
        "Create a structured, topic-faithful literature review plan and sample synthesis.",
        topic,
        review_requirements,
    ))


@app.route("/api/research-gap", methods=["POST"])
def api_research_gap():
    data = request.get_json(silent=True) or {}
    topic = (data.get("topic") or "").strip()
    context = (data.get("context") or "").strip()

    if not topic:
        return _json_err("Topic cannot be empty.", 400)

    return _handle_infer(_build_messages(
        "Identify potential research gaps and novel contribution opportunities.",
        topic,
        f"Existing knowledge context provided by user: {context}. "
        "List at least 5 specific gaps and suggest a possible research question for each.",
    ))


@app.route("/api/summarize", methods=["POST"])
def api_summarize():
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    style = data.get("style", "structured")  # structured | bullet | executive

    if not text:
        return _json_err("Text to summarize cannot be empty.", 400)
    if len(text) > 12000:
        return _json_err("Text is too long. Please paste up to ~12,000 characters.", 400)

    return _handle_infer(_build_messages(
        f"Summarize the following academic text in a {style} format.",
        text,
        "Extract: main argument, methodology, key findings, limitations, and implications.",
    ))


@app.route("/api/keywords", methods=["POST"])
def api_keywords():
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()

    if not text:
        return _json_err("Text cannot be empty.", 400)

    return _handle_infer(_build_messages(
        "Extract 8–12 precise academic keywords and suggest 3 strong paper title options.",
        text,
        "Format: first list keywords as a comma-separated line, then list the title suggestions "
        "as a numbered list.",
    ))


@app.route("/api/citation", methods=["POST"])
def api_citation():
    data = request.get_json(silent=True) or {}
    source_info = (data.get("source_info") or "").strip()
    style = (data.get("style") or "APA").upper()

    if style not in [s.upper() for s in AGENT_INSTRUCTIONS["citation_formats"]]:
        return _json_err(
            f"Unsupported citation style '{style}'. "
            f"Choose from: {', '.join(AGENT_INSTRUCTIONS['citation_formats'])}.",
            400,
        )
    if not source_info:
        return _json_err("Source information cannot be empty.", 400)

    return _handle_infer(_build_messages(
        f"Format the following source information as a {style} citation.",
        source_info,
        "Provide: (1) the full reference list entry, (2) an in-text citation example. "
        "Then add a clear warning that the user must verify the citation against the "
        "official style guide and the actual source details.",
    ))


@app.route("/api/introduction", methods=["POST"])
def api_introduction():
    data = request.get_json(silent=True) or {}
    topic = (data.get("topic") or "").strip()
    thesis = (data.get("thesis") or "").strip()

    if not topic:
        return _json_err("Topic cannot be empty.", 400)

    plagiarism_note = AGENT_INSTRUCTIONS["plagiarism_warning"]
    return _handle_infer(_build_messages(
        "Draft a compelling academic paper introduction section.",
        topic,
        f"Thesis statement hint: {thesis}. "
        "Structure: hook → background context → problem statement → significance → "
        f"thesis → paper structure overview. {plagiarism_note}",
    ))


@app.route("/api/conclusion", methods=["POST"])
def api_conclusion():
    data = request.get_json(silent=True) or {}
    content = (data.get("content") or "").strip()

    if not content:
        return _json_err("Paper content or key findings cannot be empty.", 400)

    plagiarism_note = AGENT_INSTRUCTIONS["plagiarism_warning"]
    return _handle_infer(_build_messages(
        "Write a strong academic conclusion section.",
        content,
        "Cover: summary of findings, broader implications, limitations, "
        f"future research directions, and closing statement. {plagiarism_note}",
    ))


@app.route("/api/methodology", methods=["POST"])
def api_methodology():
    data = request.get_json(silent=True) or {}
    topic = (data.get("topic") or "").strip()
    approach = data.get("approach", "mixed methods")

    if not topic:
        return _json_err("Research topic cannot be empty.", 400)

    return _handle_infer(_build_messages(
        f"Provide detailed methodology guidance for a {approach} study.",
        topic,
        "Cover: research design, data collection strategy, sampling, instruments, "
        "analysis approach, validity/reliability, ethical considerations.",
    ))


# ──────────────────────────────────────────────────────────────
#  Session / project history (server-side via Flask session)
# ──────────────────────────────────────────────────────────────
@app.route("/api/history/save", methods=["POST"])
def save_history():
    data = request.get_json(silent=True) or {}
    projects = data.get("projects")
    if projects is None:
        return _json_err("No project data provided.", 400)
    session["projects"] = projects
    session.modified = True
    return _json_ok({"message": "History saved."})


@app.route("/api/history/load", methods=["GET"])
def load_history():
    projects = session.get("projects", [])
    return _json_ok({"projects": projects})


# ──────────────────────────────────────────────────────────────
#  Entry point
# ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_ENV", "production").lower() == "development"
    missing = _check_env()
    if missing:
        logger.warning(
            "⚠️  Missing environment variables: %s — AI features will return errors until fixed.",
            ", ".join(missing),
        )
    logger.info("Starting Research Paper Assistant on http://localhost:%s", port)
    app.run(host="0.0.0.0", port=port, debug=debug)
