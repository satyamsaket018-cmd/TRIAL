# SahayakCheck — Field Task Reality Check Copilot

A voice-and-vision copilot that guides a frontline worker through a defined field-service task pack (**`FTP-SOL-104` v2.1 — Commercial Rooftop Solar Pre-Installation Reality Check**), validates evidence quality in real time, applies deterministic rules and calculations, enforces strict authority boundaries, and produces a review-ready **Task Completion Quality Dossier**.

> **Disclaimer:** Screening & evidence-capture copilot only. SahayakCheck does **not** certify structural safety, electrical safety, engineering feasibility, utility interconnection approval, regulatory compliance, or subsidy eligibility. All regulated conclusions are escalated to qualified licensed reviewers.

## Core Idea

Turn messy, noisy, multilingual field evidence into an honest, auditable, expert-review-ready dossier — without letting AI guess readings or make regulated decisions.

1. **Checklist-driven, voice-and-vision first** — Guided 7-step workflow (`S1`–`S7`) with `EN`, `Hinglish`, and `हिन्दी` prompts, optional TTS read-aloud, and high-contrast `A+` outdoor mode.
2. **Indian-language & code-mixed speech** — Live mic via Web Speech API (`hi-IN`, `en-IN`, `ta-IN`) with Web Audio API RMS/SNR noise estimation and deterministic parsing for Hinglish, Hindi Devanagari (`०-९`, `साढ़े सात`, `तीन फेज`), and Tamil-English code-mix, plus unit conversion logging (`ft → m`, `cm → m`).
3. **Real point-of-capture image quality gate** — Client-side HTML5 Canvas analyzer checking 2D discrete Laplacian variance (blur), brightness (dark/overexposed), contrast, specular glare %, and resolution with localized retake instructions.
4. **Never fabricate, always link** — Every extracted field carries bidirectional evidence provenance (`EV-###`), confidence breakdowns (penalized by poor SNR, hedge words, and conflicts), and preserves contradictory candidates side-by-side.
5. **Deterministic rules & hard authority boundary** — Exact task-pack calculations (`CALC-01`–`05`) and validation rules (`VR-01`–`10`), plus multilingual guardrails that block out-of-authority requests and create routed `ESC-###` escalation tickets logged to a chained integrity-hashed audit trail.

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL shown in the terminal, click **Load Stress Demo** in the top bar (or use individual voice/photo buttons in the left rail), and explore:
- **Guided Copilot** — 7-step walkthrough, live mic, photo upload, job card intake, and live blur test
- **Evidence & Rules** — Validation matrix (`VR-01`–`10`), evidence register with CV/SNR metrics, and authority boundary matrix
- **Dossier & Export** — Review-ready Task Completion Quality Dossier with JSON export, printable HTML/PDF export, and copyable reviewer summary
- **Stress Lab & Audit** — 11 automated in-browser stress assertions (`11/11 PASS`) and searchable integrity-chained audit trail

## Scripts

```bash
npm run build   # Type-check (tsc -b) and build production bundle
npm run lint    # Run oxlint across src/
```

## Sample Digital Task Pack Assets

Photorealistic demo site inspection photos are stored in `public/samples/`:
- `roof-overview.jpg` — Wide daylight rooftop photo
- `meter-nameplate.jpg` — Sharp 3-phase `7.5 kW` / `415.2 V` meter photo
- `meter-blurred.jpg` — Motion-blurred/glare meter stress photo (rejected by Laplacian gate)
- `db-panel.jpg` — Open DB panel showing `C16 / 16A` main breaker
- `roof-cracks.jpg` — Parapet base hairline cracks & dampness (triggers structural review escalation)

All sample manifest observations are explicitly tagged `task_pack_manifest`; arbitrary uploaded photos prompt worker confirmation rather than fabricating readings.
