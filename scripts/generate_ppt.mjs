import fs from 'node:fs';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';

const ROOT = process.cwd();
const SHOTS = path.join(ROOT, '.playwright-cli');
const IMAGES = path.join(ROOT, 'src', 'assets', 'images');
const OUT_FILE = path.join(ROOT, 'public', 'Nexora-AI-Presentation.pptx');

const ASSETS = {
  coverBg: path.join(IMAGES, 'nexora_ppt_cover_bg_1797996666204.jpg'),
  darkBg: path.join(IMAGES, 'nexora_ppt_dark_bg_1797996775234.jpg'),
  outroBg: path.join(IMAGES, 'nexora_ppt_outro_bg_1797996665987.jpg'),
  dashDeep: path.join(SHOTS, '01-dashboard-deep-space.png'),
  dashCrimson: path.join(SHOTS, '02-dashboard-crimson.png'),
  dashSolar: path.join(SHOTS, '03-dashboard-solar.png'),
  dashEmerald: path.join(SHOTS, '04-dashboard-emerald.png'),
  liveMon: path.join(SHOTS, '05-live-monitoring.png'),
  dataset: path.join(SHOTS, '06-dataset-upload.png'),
  aiTop: path.join(SHOTS, '07-ai-investigation.png'),
  aiFiveWhys: path.join(SHOTS, '09-ai-five-whys-6m.png'),
  benchmark: path.join(SHOTS, '08-reports-benchmark.png'),
  audit: path.join(SHOTS, '10-reports-audit.png'),
};

for (const [k, p] of Object.entries(ASSETS)) {
  if (!fs.existsSync(p)) {
    throw new Error(`Missing required asset "${k}": ${p}`);
  }
}

const C = {
  bg: '040919',
  panel: '0B1530',
  panelAlt: '0E1B3B',
  panelDark: '060D21',
  line: '1E335A',
  cyan: '22D3EE',
  blue: '38BDF8',
  purple: 'A855F7',
  indigo: '818CF8',
  emerald: '34D399',
  amber: 'FBBF24',
  rose: 'FB7185',
  white: 'F8FAFC',
  soft: 'CBD5E1',
  mute: '94A3B8',
};

const FONT = 'Arial';
const MONO = 'Consolas';

const pptx = new PptxGenJS();
pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
pptx.author = 'Nexora-AI Engineering Team';
pptx.company = 'Nexora-AI';
pptx.subject = 'AI-Powered Anomaly Detection & Read-Only Root Cause Diagnosis Platform';
pptx.title = 'Nexora-AI — Futuristic Telemetry Intelligence & Root Cause Diagnosis';

let wordCount = 0;
function countWords(str) {
  if (!str) return 0;
  return String(str)
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean).length;
}
function trackText(slide, text, opts) {
  if (typeof text === 'string') {
    wordCount += countWords(text);
  } else if (Array.isArray(text)) {
    for (const run of text) {
      if (run && typeof run.text === 'string') {
        wordCount += countWords(run.text);
      }
    }
  }
  slide.addText(text, opts);
}

function addBaseChrome(slide, { eyebrow, title, accent = C.cyan, slideNum, totalSlides = 12, section = 'NEXORA-AI' }) {
  slide.background = { path: ASSETS.darkBg };

  // Subtle top accent hairline
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.045,
    fill: { color: accent },
    line: { color: accent, width: 0 },
  });

  // Eyebrow
  trackText(slide, eyebrow.toUpperCase(), {
    x: 0.55,
    y: 0.28,
    w: 9.8,
    h: 0.26,
    fontFace: MONO,
    fontSize: 9.5,
    bold: true,
    color: accent,
    charSpacing: 1.8,
  });

  // Main slide title
  trackText(slide, title, {
    x: 0.55,
    y: 0.52,
    w: 11.4,
    h: 0.52,
    fontFace: FONT,
    fontSize: 25,
    bold: true,
    color: C.white,
  });

  // Thin divider under header
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 1.09,
    w: 12.23,
    h: 0.012,
    fill: { color: C.line },
    line: { color: C.line, width: 0 },
  });

  // Footer
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 7.05,
    w: 12.23,
    h: 0.01,
    fill: { color: C.line, transparency: 40 },
    line: { color: C.line, width: 0 },
  });
  slide.addText(`${section}  ·  Read-Only Multi-Agent Anomaly Detection & Root Cause Diagnosis`, {
    x: 0.55,
    y: 7.11,
    w: 9.5,
    h: 0.26,
    fontFace: FONT,
    fontSize: 8.5,
    color: C.mute,
  });
  slide.addText(`${String(slideNum).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`, {
    x: 11.6,
    y: 7.11,
    w: 1.18,
    h: 0.26,
    align: 'right',
    fontFace: MONO,
    fontSize: 8.5,
    bold: true,
    color: accent,
  });
}

function addGlassCard(slide, { x, y, w, h, borderColor = C.line, fillColor = C.panel, transparency = 18 }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.12,
    fill: { color: fillColor, transparency },
    line: { color: borderColor, width: 1.15 },
    shadow: { type: 'outer', color: '000000', blur: 10, offset: 3, angle: 90, opacity: 0.35 },
  });
}

function addFramedScreenshot(slide, { imgPath, x, y, w, borderColor = C.cyan, label }) {
  const framePad = 0.07;
  const barH = label ? 0.26 : 0;
  const imgH = w / 1.6; // Exact 1440x900 ratio preservation

  // Outer glowing glass bezel
  slide.addShape(pptx.ShapeType.roundRect, {
    x: x - framePad,
    y: y - framePad - barH,
    w: w + framePad * 2,
    h: imgH + framePad * 2 + barH,
    rectRadius: 0.1,
    fill: { color: '030816', transparency: 8 },
    line: { color: borderColor, width: 1.4 },
    shadow: { type: 'outer', color: borderColor, blur: 12, offset: 0, angle: 0, opacity: 0.28 },
  });

  if (label) {
    // Window control dots
    const dotColors = [C.rose, C.amber, C.emerald];
    dotColors.forEach((col, i) => {
      slide.addShape(pptx.ShapeType.ellipse, {
        x: x + 0.08 + i * 0.14,
        y: y - barH + 0.04,
        w: 0.085,
        h: 0.085,
        fill: { color: col },
        line: { color: col, width: 0 },
      });
    });
    slide.addText(label, {
      x: x + 0.56,
      y: y - barH - 0.01,
      w: w - 0.65,
      h: 0.2,
      fontFace: MONO,
      fontSize: 7.5,
      color: C.mute,
    });
  }

  slide.addImage({
    path: imgPath,
    x,
    y,
    w,
    h: imgH,
  });

  return { h: imgH + barH + framePad * 2 };
}

function addPill(slide, { x, y, w, h = 0.29, text, color = C.cyan, fill = C.panelDark }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.14,
    fill: { color: fill, transparency: 10 },
    line: { color, width: 0.9 },
  });
  trackText(slide, text, {
    x: x + 0.06,
    y: y + 0.02,
    w: w - 0.12,
    h: h - 0.04,
    fontFace: MONO,
    fontSize: 8.2,
    bold: true,
    color,
    align: 'center',
    valign: 'middle',
  });
}

// =============================================================================
// SLIDE 1 — TITLE & KEYNOTE HOOK (Bespoke Cover Art + Live Hero Preview)
// =============================================================================
{
  const s = pptx.addSlide();
  s.background = { path: ASSETS.coverBg };

  // Brand badge
  addPill(s, {
    x: 0.65,
    y: 0.85,
    w: 3.9,
    h: 0.34,
    text: 'LEVEL 1  ·  UNSTOP AI CHALLENGE 2026',
    color: C.cyan,
    fill: '06132E',
  });

  // Main Hero Title
  trackText(s, 'Nexora-AI', {
    x: 0.62,
    y: 1.48,
    w: 6.2,
    h: 1.15,
    fontFace: FONT,
    fontSize: 60,
    bold: true,
    color: C.white,
  });

  // Accent bar under title
  s.addShape(pptx.ShapeType.rect, {
    x: 0.65,
    y: 2.66,
    w: 1.65,
    h: 0.065,
    fill: { color: C.cyan },
    line: { color: C.cyan, width: 0 },
  });
  s.addShape(pptx.ShapeType.rect, {
    x: 2.38,
    y: 2.66,
    w: 1.1,
    h: 0.065,
    fill: { color: C.purple },
    line: { color: C.purple, width: 0 },
  });

  // Subtitle
  trackText(s, 'Autonomous Anomaly Detection &\nRead-Only Root Cause Diagnosis', {
    x: 0.65,
    y: 2.95,
    w: 5.75,
    h: 0.98,
    fontFace: FONT,
    fontSize: 22,
    bold: true,
    color: C.blue,
    lineSpacingMultiple: 1.15,
  });

  // Value proposition copy
  trackText(
    s,
    'An agentic observability platform that watches live telemetry across 14 global nodes, isolates true root causes from noisy symptom storms, and delivers citation-verified Gemini AI diagnoses in under five seconds with zero write risk to production systems.',
    {
      x: 0.65,
      y: 4.12,
      w: 5.45,
      h: 1.22,
      fontFace: FONT,
      fontSize: 12.5,
      color: C.soft,
      lineSpacingMultiple: 1.32,
    },
  );

  // Floating live screenshot on right
  addFramedScreenshot(s, {
    imgPath: ASSETS.dashDeep,
    x: 6.45,
    y: 1.72,
    w: 6.3,
    borderColor: C.cyan,
    label: 'nexora-ai.app  ·  Global Control Center (Live 3D Neural Core)',
  });

  // Bottom KPI highlights
  const heroStats = [
    { val: '14 Nodes', lbl: 'Global Telemetry Mesh', col: C.cyan },
    { val: '97%', lbl: 'Verified AI Confidence', col: C.purple },
    { val: 'HTTP 403', lbl: 'Read-Only Safety Guard', col: C.emerald },
    { val: '6 / 6', lbl: 'Benchmark Pass Rate', col: C.amber },
  ];
  heroStats.forEach((st, i) => {
    const bx = 0.65 + i * 3.04;
    addGlassCard(s, { x: bx, y: 5.98, w: 2.84, h: 0.9, borderColor: st.col, fillColor: '07122B', transparency: 14 });
    trackText(s, st.val, {
      x: bx + 0.18,
      y: 6.1,
      w: 2.48,
      h: 0.36,
      fontFace: MONO,
      fontSize: 17,
      bold: true,
      color: st.col,
    });
    trackText(s, st.lbl, {
      x: bx + 0.18,
      y: 6.48,
      w: 2.48,
      h: 0.28,
      fontFace: FONT,
      fontSize: 10,
      color: C.soft,
    });
  });

  s.addNotes(
    'Welcome to Nexora-AI, an intelligent, read-only multi-agent anomaly detection and root cause diagnosis platform built for modern distributed cloud and industrial telemetry environments.',
  );
}

// =============================================================================
// SLIDE 2 — THE PROBLEM: ALERT STORMS HIDE TRUE ROOT CAUSES
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '01 · Industry Challenge',
    title: 'Modern Outages Drown Engineers in Symptom Alerts',
    accent: C.rose,
    slideNum: 2,
  });

  // Top intro statement
  trackText(
    s,
    'When a single database slows down or a memory leak creeps across a microservice cluster, monitoring tools emit dozens of cascading alerts. Engineers lose critical incident-response minutes chasing downstream symptoms instead of pinpointing the upstream failure.',
    {
      x: 0.55,
      y: 1.32,
      w: 12.2,
      h: 0.72,
      fontFace: FONT,
      fontSize: 13.5,
      color: C.soft,
      lineSpacingMultiple: 1.3,
    },
  );

  // 3 Problem cards
  const problems = [
    {
      num: '01',
      title: 'Symptom Alert Fatigue',
      accent: C.rose,
      body: 'A slowdown inside postgres-db triggers simultaneous latency alarms on api-gateway, checkout-service, and app-server. Traditional static thresholds treat every downstream spike as a separate incident.',
      impact: '30–60 min wasted manually correlating logs & metrics',
    },
    {
      num: '02',
      title: 'Naive LLM Hallucinations',
      accent: C.amber,
      body: 'Dumping raw 500-row telemetry dumps into generic chatbots inflates token bills, triggers rate limits on healthy traffic, and risks fabricated timestamps or unsupported causal guesses without statistical proof.',
      impact: 'High cost & unverified diagnoses during outages',
    },
    {
      num: '03',
      title: 'Unsafe Write Permissions',
      accent: C.purple,
      body: 'Autonomous agents granted restart, SQL mutation, or configuration-edit permissions can amplify minor anomalies into catastrophic outages. Production diagnostics require mathematically enforced read-only boundaries.',
      impact: 'Zero tolerance for accidental state mutations',
    },
  ];
  problems.forEach((p, i) => {
    const cx = 0.55 + i * 4.16;
    addGlassCard(s, { x: cx, y: 2.24, w: 3.92, h: 3.18, borderColor: p.accent });
    trackText(s, p.num, {
      x: cx + 0.24,
      y: 2.42,
      w: 0.9,
      h: 0.42,
      fontFace: MONO,
      fontSize: 22,
      bold: true,
      color: p.accent,
    });
    trackText(s, p.title, {
      x: cx + 0.24,
      y: 2.9,
      w: 3.44,
      h: 0.4,
      fontFace: FONT,
      fontSize: 16,
      bold: true,
      color: C.white,
    });
    trackText(s, p.body, {
      x: cx + 0.24,
      y: 3.38,
      w: 3.44,
      h: 1.32,
      fontFace: FONT,
      fontSize: 11.2,
      color: C.soft,
      lineSpacingMultiple: 1.28,
    });
    s.addShape(pptx.ShapeType.rect, {
      x: cx + 0.24,
      y: 4.82,
      w: 3.44,
      h: 0.012,
      fill: { color: p.accent, transparency: 45 },
      line: { color: p.accent, width: 0 },
    });
    trackText(s, p.impact, {
      x: cx + 0.24,
      y: 4.92,
      w: 3.44,
      h: 0.36,
      fontFace: MONO,
      fontSize: 8.8,
      bold: true,
      color: p.accent,
    });
  });

  // Bottom transformation strip
  addGlassCard(s, { x: 0.55, y: 5.72, w: 12.23, h: 1.05, borderColor: C.cyan, fillColor: '071633' });
  trackText(s, 'THE NEXORA-AI SHIFT', {
    x: 0.85,
    y: 5.88,
    w: 3.0,
    h: 0.25,
    fontFace: MONO,
    fontSize: 9,
    bold: true,
    color: C.cyan,
  });
  trackText(s, '30–60 min manual triage  →  < 5 sec verified root cause', {
    x: 0.85,
    y: 6.14,
    w: 8.2,
    h: 0.42,
    fontFace: FONT,
    fontSize: 18,
    bold: true,
    color: C.white,
  });
  addPill(s, { x: 9.7, y: 6.08, w: 2.8, h: 0.38, text: 'MATH-FIRST · ZERO MUTATION', color: C.emerald, fill: '05201A' });

  s.addNotes(
    'This slide frames the core observability problem Nexora-AI solves: cascading alert storms, unreliable raw-prompt LLM triage, and safety risks from write-enabled automation.',
  );
}

// =============================================================================
// SLIDE 3 — GLOBAL CONTROL CENTER (Full Hero Screenshot Showcase)
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '02 · Product Experience',
    title: 'Global Control Center with Interactive 3D Neural Telemetry Core',
    accent: C.cyan,
    slideNum: 3,
  });

  addFramedScreenshot(s, {
    imgPath: ASSETS.dashDeep,
    x: 0.58,
    y: 1.62,
    w: 8.45,
    borderColor: C.cyan,
    label: 'Nexora-AI  ·  Dashboard  ·  Interactive Three.js Neural Core & Live Gemini Verification',
  });

  // Right-side feature breakdown column
  const features = [
    {
      col: C.cyan,
      t: '3D Neural Quantum Core',
      d: 'Interactive Three.js synaptic sphere replaces flat maps. Touch or hover to energize the reactive theme glow; drag to orbit and click any node to inspect live CPU, RAM, temp, traffic, and latency.',
    },
    {
      col: C.emerald,
      t: 'Left Telemetry Health Rail',
      d: 'Instant situational awareness across System Health Score (84%), Total Devices (14 nodes), Peak Anomaly Score (100/100), Active Alerts, and Normal vs Abnormal ratios.',
    },
    {
      col: C.purple,
      t: 'Right AI Analysis Rail',
      d: 'Live Hybrid AI Score (99/100), Anomaly Classification, Gemini 3.5 Flash-Lite Diagnosis (completed live in 3,902ms), Citation-Gated Confidence (97%), and Root Cause Prediction.',
    },
    {
      col: C.rose,
      t: 'Investigation Results Panel',
      d: 'Prominent status banner distinguishes All Clear, Warning, and Critical states—linking directly to supporting log evidence (E1, E2) and read-only corrective actions.',
    },
  ];
  features.forEach((f, i) => {
    const fy = 1.38 + i * 1.36;
    addGlassCard(s, { x: 9.28, y: fy, w: 3.5, h: 1.22, borderColor: f.col });
    trackText(s, f.t, {
      x: 9.48,
      y: fy + 0.13,
      w: 3.1,
      h: 0.28,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: f.col,
    });
    trackText(s, f.d, {
      x: 9.48,
      y: fy + 0.42,
      w: 3.1,
      h: 0.72,
      fontFace: FONT,
      fontSize: 9.3,
      color: C.soft,
      lineSpacingMultiple: 1.22,
    });
  });

  s.addNotes(
    'Here is a live capture of the Nexora-AI Global Control Center showing a real Gemini-3.5-Flash-Lite synthesis completed in 3.9 seconds alongside the interactive 3D neural core and 14 monitored nodes.',
  );
}

// =============================================================================
// SLIDE 4 — SIGNATURE INNOVATION: 4 GLOBE-SYNCED CONTRAST THEMES (2x2 Grid!)
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '03 · Signature Visual Engineering',
    title: 'Four Contrast-Engineered Themes Synced to the 3D Globe',
    accent: C.purple,
    slideNum: 4,
  });

  trackText(
    s,
    'In Auto mode, the entire interface—backdrop, grid, starfield, navigation, glowing borders, buttons, and 3D Neural Core—dynamically adapts to live telemetry severity. Hovering or touching the core intensifies the active theme energy across the screen.',
    {
      x: 0.55,
      y: 1.24,
      w: 12.23,
      h: 0.46,
      fontFace: FONT,
      fontSize: 11.2,
      color: C.soft,
    },
  );

  const themes = [
    {
      name: 'CRIMSON  ·  Auto: Critical Alert',
      desc: 'Volcanic crimson vs deep indigo-cyan contrast signals severe outages.',
      img: ASSETS.dashCrimson,
      col: C.rose,
      x: 0.65,
      y: 2.1,
    },
    {
      name: 'DEEP SPACE  ·  Default Command Mode',
      desc: 'Midnight navy paired with electric cyan and royal purple gradients.',
      img: ASSETS.dashDeep,
      col: C.cyan,
      x: 6.82,
      y: 2.1,
    },
    {
      name: 'SOLAR  ·  Auto: Warning / Drift',
      desc: 'Burnished amber-gold contrasted against deep midnight teal-cyan.',
      img: ASSETS.dashSolar,
      col: C.amber,
      x: 0.65,
      y: 4.78,
    },
    {
      name: 'EMERALD  ·  Auto: Healthy System',
      desc: 'Bio-emerald telemetry paired with deep violet-slate inner core glow.',
      img: ASSETS.dashEmerald,
      col: C.emerald,
      x: 6.82,
      y: 4.78,
    },
  ];

  // Fit 4 screenshots cleanly with 1.6:1 ratio! width 3.3 -> height 2.0625
  themes.forEach((th) => {
    addFramedScreenshot(s, {
      imgPath: th.img,
      x: th.x,
      y: th.y,
      w: 3.25,
      borderColor: th.col,
      label: th.name.split('·')[0].trim(),
    });
    // Side caption panel next to each shot
    addGlassCard(s, {
      x: th.x + 3.45,
      y: th.y - 0.12,
      w: 2.4,
      h: 2.12,
      borderColor: th.col,
      fillColor: '060E24',
    });
    trackText(s, th.name.split('·')[0].trim(), {
      x: th.x + 3.62,
      y: th.y + 0.08,
      w: 2.05,
      h: 0.34,
      fontFace: MONO,
      fontSize: 13.5,
      bold: true,
      color: th.col,
    });
    trackText(s, th.name.split('·')[1].trim(), {
      x: th.x + 3.62,
      y: th.y + 0.44,
      w: 2.05,
      h: 0.28,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: C.white,
    });
    trackText(s, th.desc, {
      x: th.x + 3.62,
      y: th.y + 0.82,
      w: 2.05,
      h: 0.88,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.soft,
      lineSpacingMultiple: 1.25,
    });
  });

  s.addNotes(
    'This slide demonstrates all four live screenshots of the theme engine: Crimson for critical alerts, Solar for warnings, Emerald for healthy baselines, and Deep Space for command-center exploration.',
  );
}

// =============================================================================
// SLIDE 5 — MATH-FIRST, LLM-SECOND ARCHITECTURE DIAGRAM
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '04 · System Architecture',
    title: 'Math-First, LLM-Second Multi-Agent Pipeline',
    accent: C.blue,
    slideNum: 5,
  });

  trackText(
    s,
    'Instead of handing raw telemetry straight to an LLM, Nexora-AI enforces deterministic statistical detection and strictly read-only evidence collection first—passing only a compact, verified Evidence Packet (~250–400 tokens) to Gemini.',
    {
      x: 0.55,
      y: 1.28,
      w: 12.23,
      h: 0.52,
      fontFace: FONT,
      fontSize: 12,
      color: C.soft,
    },
  );

  // 5 Horizontal pipeline nodes
  const stages = [
    {
      step: 'STAGE 01',
      title: 'Telemetry Ingestion',
      color: C.cyan,
      items: ['Live stream generator', 'CSV / JSON upload', 'POST /api/ingest webhook', 'REST · WebSocket · MQTT'],
    },
    {
      step: 'STAGE 02',
      title: 'Read-Only Gateway',
      color: C.emerald,
      items: ['Whitelisted reads only', 'Zero mutating methods', 'HTTP 403 mutation guard', 'Immutable audit trace'],
    },
    {
      step: 'STAGE 03',
      title: 'Dual Math Detector',
      color: C.amber,
      items: ['Robust MAD Z-Score', 'Multivariate L2 Drift', '3.5σ adaptive threshold', 'Baseline window compare'],
    },
    {
      step: 'STAGE 04',
      title: '3-Agent Investigation',
      color: C.purple,
      items: ['Signal Analyst agent', 'Evidence Investigator', 'Causal Diagnostician', 'Service topology scoring'],
    },
    {
      step: 'STAGE 05',
      title: 'Gemini Synthesis',
      color: C.rose,
      items: ['Tier 0: 0-token math gate', 'Tier 1: flash-lite default', 'Tier 2: helium escalation', 'Citation gate E1..En'],
    },
  ];

  stages.forEach((st, i) => {
    const sx = 0.55 + i * 2.5;
    addGlassCard(s, { x: sx, y: 2.08, w: 2.22, h: 2.68, borderColor: st.color });
    addPill(s, { x: sx + 0.18, y: 2.26, w: 1.15, h: 0.26, text: st.step, color: st.color, fill: '050D22' });
    trackText(s, st.title, {
      x: sx + 0.16,
      y: 2.62,
      w: 1.9,
      h: 0.44,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: C.white,
    });
    s.addShape(pptx.ShapeType.rect, {
      x: sx + 0.16,
      y: 3.12,
      w: 1.9,
      h: 0.012,
      fill: { color: st.color, transparency: 40 },
      line: { color: st.color, width: 0 },
    });
    trackText(s, st.items.map((x) => `• ${x}`).join('\n'), {
      x: sx + 0.16,
      y: 3.24,
      w: 1.9,
      h: 1.38,
      fontFace: FONT,
      fontSize: 9.8,
      color: C.soft,
      lineSpacingMultiple: 1.36,
    });

    if (i < stages.length - 1) {
      s.addShape(pptx.ShapeType.rightArrow, {
        x: sx + 2.26,
        y: 3.3,
        w: 0.2,
        h: 0.26,
        fill: { color: C.cyan },
        line: { color: C.cyan, width: 0 },
      });
    }
  });

  // Bottom 3 tech-stack pillars
  const pillars = [
    {
      label: 'FRONTEND EXPERIENCE',
      val: 'React 19 · TypeScript · Tailwind · Three.js',
      desc: 'Glassmorphic 6-section control center, interactive 3D WebGL neural core, and animated SVG telemetry charts.',
      col: C.cyan,
    },
    {
      label: 'BACKEND & SECURITY',
      val: 'Express · Node.js v22 · HTTP 403 Guard',
      desc: 'Server-side GEMINI_API_KEY isolation, rate-limited token bucket (12 req/min), FNV-1a fingerprint cache.',
      col: C.emerald,
    },
    {
      label: 'AI & OBSERVABILITY ENGINE',
      val: '@google/genai Interactions API',
      desc: 'Smart routing between gemini-3.5-flash-lite and gemini-helium with automatic 429 quota failover & JSON schema.',
      col: C.purple,
    },
  ];
  pillars.forEach((pl, i) => {
    const px = 0.55 + i * 4.16;
    addGlassCard(s, { x: px, y: 5.14, w: 3.92, h: 1.62, borderColor: pl.col, fillColor: '071129' });
    trackText(s, pl.label, {
      x: px + 0.22,
      y: 5.3,
      w: 3.48,
      h: 0.24,
      fontFace: MONO,
      fontSize: 8.5,
      bold: true,
      color: pl.col,
    });
    trackText(s, pl.val, {
      x: px + 0.22,
      y: 5.56,
      w: 3.48,
      h: 0.34,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: C.white,
    });
    trackText(s, pl.desc, {
      x: px + 0.22,
      y: 5.96,
      w: 3.48,
      h: 0.68,
      fontFace: FONT,
      fontSize: 9.8,
      color: C.soft,
      lineSpacingMultiple: 1.25,
    });
  });

  s.addNotes(
    'Our architecture guarantees accuracy, speed, and zero side effects by executing deterministic statistical detection and read-only evidence extraction before invoking the Gemini Interactions API.',
  );
}

// =============================================================================
// SLIDE 6 — LIVE MONITORING & MULTI-PROTOCOL TELEMETRY
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '05 · Real-Time Observability',
    title: 'Live Monitoring with Six Animated Signal Graphs & Multi-Protocol Feeds',
    accent: C.cyan,
    slideNum: 6,
  });

  addFramedScreenshot(s, {
    imgPath: ASSETS.liveMon,
    x: 0.58,
    y: 1.65,
    w: 7.75,
    borderColor: C.cyan,
    label: 'Live Monitoring & Anomaly Detection  ·  60-pt Window  ·  REST / WebSocket / MQTT',
  });

  // Right column cards
  addGlassCard(s, { x: 8.62, y: 1.38, w: 4.16, h: 2.38, borderColor: C.blue });
  trackText(s, 'SIX CORE TELEMETRY SIGNALS', {
    x: 8.84,
    y: 1.54,
    w: 3.72,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.blue,
  });
  trackText(
    s,
    'Every chart overlays real-time sensor readings against adaptive dashed baseline thresholds and highlights state transitions instantly:\n\n• CPU Usage & Memory Utilization (%)\n• Core Thermal Temperature (°C)\n• Network Throughput Traffic (Mbps)\n• API / DB Response Latency (ms)\n• Composite Device Health Score (%)',
    {
      x: 8.84,
      y: 1.82,
      w: 3.72,
      h: 1.8,
      fontFace: FONT,
      fontSize: 10.2,
      color: C.soft,
      lineSpacingMultiple: 1.26,
    },
  );

  addGlassCard(s, { x: 8.62, y: 3.94, w: 4.16, h: 1.48, borderColor: C.purple });
  trackText(s, 'MULTI-PROTOCOL INGESTION ADAPTERS', {
    x: 8.84,
    y: 4.1,
    w: 3.72,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.purple,
  });
  trackText(
    s,
    '• REST API — Live POST /api/ingest webhook accepting 20–500 JSON rows.\n• WebSocket — Low-latency continuous telemetry stream simulation.\n• MQTT — Topic schema sensors/nexora-ai/+/telemetry for IoT brokers.',
    {
      x: 8.84,
      y: 4.38,
      w: 3.72,
      h: 0.94,
      fontFace: FONT,
      fontSize: 9.8,
      color: C.soft,
      lineSpacingMultiple: 1.26,
    },
  );

  addGlassCard(s, { x: 8.62, y: 5.58, w: 4.16, h: 1.15, borderColor: C.emerald, fillColor: '06201D' });
  trackText(s, 'INTERACTIVE CONTROLS', {
    x: 8.84,
    y: 5.72,
    w: 3.72,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.emerald,
  });
  trackText(
    s,
    'Start / Pause live streaming, inject deterministic faults on demand, trigger instant dataset refresh, or inspect the AI Anomaly Detection Matrix below the graphs.',
    {
      x: 8.84,
      y: 5.98,
      w: 3.72,
      h: 0.65,
      fontFace: FONT,
      fontSize: 9.6,
      color: C.soft,
      lineSpacingMultiple: 1.24,
    },
  );

  s.addNotes(
    'Live Monitoring visualizes CPU, memory, temperature, network traffic, latency, and device health simultaneously with color-coded Normal, Warning, and Critical indicators.',
  );
}

// =============================================================================
// SLIDE 7 — DATASET UPLOAD & FAULT SIMULATOR (Left Copy, Right Screenshot)
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '06 · Data Ingestion & Testing',
    title: 'Upload Custom Telemetry or Simulate Deterministic Fault Scenarios',
    accent: C.purple,
    slideNum: 7,
  });

  // Left side narrative cards
  addGlassCard(s, { x: 0.55, y: 1.4, w: 4.25, h: 2.02, borderColor: C.cyan });
  trackText(s, 'CSV / JSON IN-MEMORY VALIDATION', {
    x: 0.78,
    y: 1.56,
    w: 3.8,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.cyan,
  });
  trackText(
    s,
    'Drag-and-drop custom datasets containing 20 to 500 telemetry rows with cpu_usage_pct, memory_usage_pct, api_response_time_ms, db_response_time_ms, and http_error_count. Files are validated strictly read-only in memory with a downloadable Sample CSV template.',
    {
      x: 0.78,
      y: 1.85,
      w: 3.8,
      h: 1.44,
      fontFace: FONT,
      fontSize: 10.3,
      color: C.soft,
      lineSpacingMultiple: 1.28,
    },
  );

  addGlassCard(s, { x: 0.55, y: 3.6, w: 4.25, h: 1.98, borderColor: C.purple });
  trackText(s, '6 REPRODUCIBLE FAULT SCENARIOS', {
    x: 0.78,
    y: 3.76,
    w: 3.8,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.purple,
  });
  trackText(
    s,
    '• Normal baseline (validates 0 false positives)\n• High CPU saturation\n• Memory leak ramp\n• Slow API gateway\n• Database latency (postgres-db focus)\n• Application HTTP error burst',
    {
      x: 0.78,
      y: 4.05,
      w: 3.8,
      h: 1.38,
      fontFace: FONT,
      fontSize: 10.2,
      color: C.soft,
      lineSpacingMultiple: 1.28,
    },
  );

  addGlassCard(s, { x: 0.55, y: 5.75, w: 4.25, h: 1.0, borderColor: C.amber, fillColor: '1F1707' });
  trackText(s, 'SEEDED REPRODUCIBILITY & HISTORY', {
    x: 0.78,
    y: 5.9,
    w: 3.8,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.5,
    bold: true,
    color: C.amber,
  });
  trackText(
    s,
    'Specify any seed (0–99999) for repeatable audits and search past runs by severity or keyword in Saved Investigation History.',
    {
      x: 0.78,
      y: 6.16,
      w: 3.8,
      h: 0.52,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.soft,
      lineSpacingMultiple: 1.2,
    },
  );

  // Right framed screenshot
  addFramedScreenshot(s, {
    imgPath: ASSETS.dataset,
    x: 5.08,
    y: 1.72,
    w: 7.7,
    borderColor: C.purple,
    label: 'Dataset Upload & Simulator  ·  Active 60-Row Preview Table',
  });

  s.addNotes(
    'Engineers can upload real production CSV/JSON logs or generate seeded fault scenarios immediately to benchmark the anomaly detector and AI investigation pipeline.',
  );
}

// =============================================================================
// SLIDE 8 — AI INVESTIGATION: PROBLEM & CITATION-GATED EVIDENCE
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '07 · Explainable AI Diagnostics',
    title: 'Problem Identification Backed by Timestamped, Citation-Gated Evidence',
    accent: C.cyan,
    slideNum: 8,
  });

  // Top wide screenshot (center aligned)
  addFramedScreenshot(s, {
    imgPath: ASSETS.aiTop,
    x: 2.02,
    y: 1.56,
    w: 6.72,
    borderColor: C.cyan,
    label: 'AI Root Cause Investigation  ·  97% Confidence  ·  Citation Gate 2/2 Verified',
  });

  // Small side badges next to screenshot to use horizontal space richly
  addGlassCard(s, { x: 0.55, y: 1.5, w: 1.28, h: 4.12, borderColor: C.rose, fillColor: '180712' });
  trackText(s, '97%', {
    x: 0.58,
    y: 1.85,
    w: 1.22,
    h: 0.45,
    fontFace: MONO,
    fontSize: 21,
    bold: true,
    color: C.cyan,
    align: 'center',
  });
  trackText(s, 'VERIFIED\nCONFIDENCE', {
    x: 0.58,
    y: 2.3,
    w: 1.22,
    h: 0.42,
    fontFace: MONO,
    fontSize: 7.8,
    color: C.soft,
    align: 'center',
  });
  s.addShape(pptx.ShapeType.rect, { x: 0.72, y: 2.9, w: 0.94, h: 0.012, fill: { color: C.line }, line: { color: C.line, width: 0 } });
  trackText(s, '2/2', {
    x: 0.58,
    y: 3.12,
    w: 1.22,
    h: 0.4,
    fontFace: MONO,
    fontSize: 20,
    bold: true,
    color: C.emerald,
    align: 'center',
  });
  trackText(s, 'CITATIONS\nVALIDATED', {
    x: 0.58,
    y: 3.55,
    w: 1.22,
    h: 0.42,
    fontFace: MONO,
    fontSize: 7.8,
    color: C.soft,
    align: 'center',
  });
  s.addShape(pptx.ShapeType.rect, { x: 0.72, y: 4.14, w: 0.94, h: 0.012, fill: { color: C.line }, line: { color: C.line, width: 0 } });
  trackText(s, '0', {
    x: 0.58,
    y: 4.35,
    w: 1.22,
    h: 0.4,
    fontFace: MONO,
    fontSize: 21,
    bold: true,
    color: C.purple,
    align: 'center',
  });
  trackText(s, 'TOKENS ON\nCACHE HIT', {
    x: 0.58,
    y: 4.78,
    w: 1.22,
    h: 0.42,
    fontFace: MONO,
    fontSize: 7.8,
    color: C.soft,
    align: 'center',
  });

  // Right callout cards beside screenshot
  const sideNotes = [
    {
      t: '01 · What Went Wrong',
      d: 'Database response times spiked severely beyond baseline limits, creating widespread downstream API latency.',
      c: C.cyan,
    },
    {
      t: '02 · Where It Happened',
      d: 'Pinpointed to postgres-db across 2026-12-22T09:36Z–09:59Z while isolating downstream symptoms.',
      c: C.blue,
    },
    {
      t: '03 · Why & Proof (E1, E2)',
      d: 'Server verifies every AI cited_evidence_id against real log lines before returning the JSON diagnosis.',
      c: C.emerald,
    },
  ];
  sideNotes.forEach((n, i) => {
    addGlassCard(s, { x: 9.0, y: 1.5 + i * 1.41, w: 3.78, h: 1.26, borderColor: n.c });
    trackText(s, n.t, {
      x: 9.2,
      y: 1.65 + i * 1.41,
      w: 3.38,
      h: 0.28,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: n.c,
    });
    trackText(s, n.d, {
      x: 9.2,
      y: 1.98 + i * 1.41,
      w: 3.38,
      h: 0.68,
      fontFace: FONT,
      fontSize: 9.8,
      color: C.soft,
      lineSpacingMultiple: 1.25,
    });
  });

  // Bottom horizontal proof ribbon
  addGlassCard(s, { x: 0.55, y: 5.98, w: 12.23, h: 0.85, borderColor: C.purple, fillColor: '0B112B' });
  trackText(
    s,
    'E1 · db_response_time_ms: baseline 22.96 ms → anomaly mean 300.85 ms (peak 389.9 ms)     |     E2 · api_response_time_ms: baseline 166.47 ms → peak 466.25 ms',
    {
      x: 0.78,
      y: 6.18,
      w: 11.75,
      h: 0.45,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.white,
      align: 'center',
      valign: 'middle',
    },
  );

  s.addNotes(
    'Every Nexora-AI investigation answers What, Where, and Why with verbatim read-only log snapshots verified by the server citation gate.',
  );
}

// =============================================================================
// SLIDE 9 — FIVE WHYS & 6M ROOT CAUSE CLASSIFICATION
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '08 · Deep Causal Methodology',
    title: 'Five Whys Reasoning Chain & Industrial 6M Root Cause Framework',
    accent: C.emerald,
    slideNum: 9,
  });

  // Left insights column
  addGlassCard(s, { x: 0.55, y: 1.4, w: 4.15, h: 2.38, borderColor: C.cyan });
  trackText(s, 'STEP-BY-STEP FIVE WHYS (W1 → W5)', {
    x: 0.76,
    y: 1.56,
    w: 3.72,
    h: 0.26,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.cyan,
  });
  trackText(
    s,
    'Automatically traces outward symptoms back to the fundamental causal trigger:\n\nW1  API latencies rose across dependent endpoints.\nW2  Upstream calls stalled waiting on DB queries.\nW3  Database timings spiked above baseline limits.\nW4  Query inefficiency or lock contention emerged.\nW5  Resource saturation degraded core DB execution.',
    {
      x: 0.76,
      y: 1.88,
      w: 3.72,
      h: 1.76,
      fontFace: FONT,
      fontSize: 9.6,
      color: C.soft,
      lineSpacingMultiple: 1.24,
    },
  );

  addGlassCard(s, { x: 0.55, y: 3.96, w: 4.15, h: 2.8, borderColor: C.emerald });
  trackText(s, '6M ISHIKAWA CLASSIFICATION', {
    x: 0.76,
    y: 4.12,
    w: 3.72,
    h: 0.26,
    fontFace: MONO,
    fontSize: 8.8,
    bold: true,
    color: C.emerald,
  });
  const mItems = [
    ['Man', 'Operator / deploy actions', 'Low'],
    ['Machine', 'Compute, DB engine & runtime', 'PRIMARY'],
    ['Method', 'Query plans, retries, timeouts', 'Contrib.'],
    ['Material', 'Payload spikes & data volume', 'Contrib.'],
    ['Measurement', 'Sensors & threshold integrity', 'Low'],
    ['Milieu', 'Network jitter & thermal load', 'Low'],
  ];
  mItems.forEach(([k, v, tag], idx) => {
    const ry = 4.44 + idx * 0.36;
    const isP = tag === 'PRIMARY';
    trackText(s, k, {
      x: 0.76,
      y: ry,
      w: 1.15,
      h: 0.28,
      fontFace: FONT,
      fontSize: 9.8,
      bold: true,
      color: isP ? C.cyan : C.white,
    });
    trackText(s, v, {
      x: 1.88,
      y: ry,
      w: 1.82,
      h: 0.28,
      fontFace: FONT,
      fontSize: 8.8,
      color: C.soft,
    });
    trackText(s, tag, {
      x: 3.68,
      y: ry,
      w: 0.85,
      h: 0.28,
      fontFace: MONO,
      fontSize: 8.2,
      bold: true,
      align: 'right',
      color: isP ? C.cyan : tag === 'Contrib.' ? C.purple : C.mute,
    });
  });

  // Right large screenshot
  addFramedScreenshot(s, {
    imgPath: ASSETS.aiFiveWhys,
    x: 4.98,
    y: 1.72,
    w: 7.8,
    borderColor: C.emerald,
    label: 'AI Investigation  ·  Five Whys, Root Cause Identification & 6M Classification',
  });

  s.addNotes(
    'Nexora-AI combines software SRE rigor with industrial quality engineering through automated Five Whys causal chains and 6M Ishikawa classification, followed by corrective and preventive recommendations.',
  );
}

// =============================================================================
// SLIDE 10 — STRICT READ-ONLY SAFETY FIREWALL (HTTP 403 PROOF!)
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '09 · Security & Safety Governance',
    title: 'Structurally Read-Only Firewall with Live HTTP 403 Proof',
    accent: C.emerald,
    slideNum: 10,
  });

  // Top 3 security badges strip
  const secCards = [
    {
      t: 'Zero Mutating Methods',
      d: 'Client ReadOnlyGateway exposes only whitelisted reads: get_metrics, get_logs, get_service_topology, get_anomaly_events.',
      c: C.cyan,
    },
    {
      t: 'Server HTTP 403 Guard',
      d: 'POST /api/audit/test-write-block blocks "DELETE FROM incidents" live with HTTP 403 Forbidden and logs WRITE_BLOCKED.',
      c: C.rose,
    },
    {
      t: 'Server-Only API Secrets',
      d: 'GEMINI_API_KEY stays strictly in server-side env variables. Zero credentials or key inputs ever touch the browser UI.',
      c: C.emerald,
    },
  ];
  secCards.forEach((sc, i) => {
    const sx = 0.55 + i * 4.16;
    addGlassCard(s, { x: sx, y: 1.32, w: 3.92, h: 1.15, borderColor: sc.c });
    trackText(s, sc.t, {
      x: sx + 0.2,
      y: 1.44,
      w: 3.52,
      h: 0.28,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: sc.c,
    });
    trackText(s, sc.d, {
      x: sx + 0.2,
      y: 1.74,
      w: 3.52,
      h: 0.62,
      fontFace: FONT,
      fontSize: 9.2,
      color: C.soft,
      lineSpacingMultiple: 1.22,
    });
  });

  // Large centered proof screenshot (width 6.6 -> height 4.125)
  addFramedScreenshot(s, {
    imgPath: ASSETS.audit,
    x: 3.36,
    y: 2.86,
    w: 6.45,
    borderColor: C.emerald,
    label: 'Reports  ·  Read-Only Audit Log  ·  Live HTTP 403 WRITE_BLOCKED Trace',
  });

  // Left floating summary pill stack
  addGlassCard(s, { x: 0.55, y: 2.82, w: 2.52, h: 3.92, borderColor: C.cyan, fillColor: '061328' });
  trackText(s, 'LIVE TRACE SUMMARY', {
    x: 0.74,
    y: 2.98,
    w: 2.14,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.5,
    bold: true,
    color: C.cyan,
  });
  const traceStats = [
    ['9', 'Total Logged Calls', C.white],
    ['8', 'Read-Only Allowed', C.emerald],
    ['1', 'Write Attempts Blocked', C.rose],
    ['403', 'HTTP Firewall Status', C.amber],
  ];
  traceStats.forEach(([v, l, col], idx) => {
    trackText(s, v, {
      x: 0.74,
      y: 3.36 + idx * 0.82,
      w: 2.14,
      h: 0.38,
      fontFace: MONO,
      fontSize: 22,
      bold: true,
      color: col,
    });
    trackText(s, l, {
      x: 0.74,
      y: 3.74 + idx * 0.82,
      w: 2.14,
      h: 0.26,
      fontFace: FONT,
      fontSize: 9.2,
      color: C.mute,
    });
  });

  // Right floating compliance box
  addGlassCard(s, { x: 10.12, y: 2.82, w: 2.66, h: 3.92, borderColor: C.purple, fillColor: '110A29' });
  trackText(s, 'GUARANTEED SAFE', {
    x: 10.32,
    y: 2.98,
    w: 2.26,
    h: 0.24,
    fontFace: MONO,
    fontSize: 8.5,
    bold: true,
    color: C.purple,
  });
  trackText(
    s,
    'Safety is enforced architecturally in code—not merely requested inside an LLM system prompt.\n\nEven if an agent attempts:\n• Service restart\n• SQL DROP / DELETE\n• Config mutation\n\nEvery call is intercepted, denied, and appended to the immutable UTC audit log for compliance review.',
    {
      x: 10.32,
      y: 3.32,
      w: 2.26,
      h: 3.22,
      fontFace: FONT,
      fontSize: 9.7,
      color: C.soft,
      lineSpacingMultiple: 1.28,
    },
  );

  s.addNotes(
    'This live capture proves our read-only safety guarantee: attempting DELETE FROM incidents returns HTTP 403 and records SRV-004 WRITE BLOCKED in the immutable audit trail.',
  );
}

// =============================================================================
// SLIDE 11 — BENCHMARK ACCURACY & LLM EFFICIENCY
// =============================================================================
{
  const s = pptx.addSlide();
  addBaseChrome(s, {
    eyebrow: '10 · Quantitative Proof',
    title: '100% Benchmark Accuracy & 91% Average Token Compression',
    accent: C.amber,
    slideNum: 11,
  });

  // Large top screenshot (width 7.95 -> height 4.97)
  addFramedScreenshot(s, {
    imgPath: ASSETS.benchmark,
    x: 0.58,
    y: 1.66,
    w: 7.9,
    borderColor: C.blue,
    label: 'Reports  ·  6-Scenario Accuracy Benchmark & Live Server Token Counters',
  });

  // Right KPI column
  const benchKpis = [
    { v: '6 / 6', t: 'Root-Cause Accuracy', d: '100% pass rate across all 6 deterministic fault scenarios (seed 42).', c: C.emerald },
    { v: '0', t: 'False Positives', d: 'Tier 0 math gate confirms healthy baselines with zero wasted LLM tokens.', c: C.cyan },
    { v: '91%', t: 'Avg Token Compression', d: 'Compact Evidence Packets replace bloated 500-row raw telemetry prompts.', c: C.purple },
    { v: '4,878', t: 'Tokens Saved (Live Run)', d: 'Session counter comparing L1 cache + packet compression vs naive prompts.', c: C.amber },
  ];
  benchKpis.forEach((bk, i) => {
    const by = 1.38 + i * 1.36;
    addGlassCard(s, { x: 8.76, y: by, w: 4.02, h: 1.2, borderColor: bk.c });
    trackText(s, bk.v, {
      x: 8.96,
      y: by + 0.14,
      w: 1.35,
      h: 0.44,
      fontFace: MONO,
      fontSize: 22,
      bold: true,
      color: bk.c,
    });
    trackText(s, bk.t, {
      x: 10.22,
      y: by + 0.2,
      w: 2.38,
      h: 0.3,
      fontFace: FONT,
      fontSize: 11.5,
      bold: true,
      color: C.white,
    });
    trackText(s, bk.d, {
      x: 8.96,
      y: by + 0.62,
      w: 3.62,
      h: 0.48,
      fontFace: FONT,
      fontSize: 9.2,
      color: C.soft,
      lineSpacingMultiple: 1.2,
    });
  });

  s.addNotes(
    'Our benchmark tab tracks real server-side efficiency metrics alongside repeatable multi-scenario accuracy tests. Healthy traffic consumes 0 tokens, and repeat anomalies hit the L1 FNV-1a fingerprint cache at 0 tokens.',
  );
}

// =============================================================================
// SLIDE 12 — LEVEL 2 ROADMAP & CLOSING VISION (Quantum Horizon Outro Art)
// =============================================================================
{
  const s = pptx.addSlide();
  s.background = { path: ASSETS.outroBg };

  addPill(s, {
    x: 0.65,
    y: 0.65,
    w: 3.55,
    h: 0.32,
    text: '11 · ROADMAP & FINAL STAGE VISION',
    color: C.cyan,
    fill: '06122B',
  });

  trackText(s, 'From Detection to Autonomous\nObservability Intelligence', {
    x: 0.65,
    y: 1.15,
    w: 11.8,
    h: 1.2,
    fontFace: FONT,
    fontSize: 34,
    bold: true,
    color: C.white,
    lineSpacingMultiple: 1.12,
  });

  // 3 Future Roadmap Pillars
  const road = [
    {
      phase: 'LEVEL 2 · PHASE 1',
      title: 'Live Cloud Connectors',
      col: C.cyan,
      body: 'Read-only adapters for Prometheus, OpenTelemetry traces, Grafana alerts, and PostgreSQL pg_stat_statements views—zero code intrusion required.',
    },
    {
      phase: 'LEVEL 2 · PHASE 2',
      title: 'Human-Approved Playbooks',
      col: C.purple,
      body: 'Generate reviewable remediation runbooks and dry-run rollback simulations requiring explicit SRE approval before any change leaves read-only mode.',
    },
    {
      phase: 'LEVEL 2 · PHASE 3',
      title: 'Enterprise Incident Memory',
      col: C.emerald,
      body: 'Persistent historical root-cause analytics, cross-team SLA reporting, and read-only Slack / PagerDuty alert enrichment with live citation cards.',
    },
  ];
  road.forEach((r, i) => {
    const rx = 0.65 + i * 4.12;
    addGlassCard(s, { x: rx, y: 2.68, w: 3.82, h: 2.26, borderColor: r.col, fillColor: '060E24', transparency: 16 });
    addPill(s, { x: rx + 0.2, y: 2.86, w: 1.65, h: 0.26, text: r.phase, color: r.col, fill: '040A19' });
    trackText(s, r.title, {
      x: rx + 0.2,
      y: 3.24,
      w: 3.42,
      h: 0.36,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.white,
    });
    trackText(s, r.body, {
      x: rx + 0.2,
      y: 3.68,
      w: 3.42,
      h: 1.05,
      fontFace: FONT,
      fontSize: 10.5,
      color: C.soft,
      lineSpacingMultiple: 1.3,
    });
  });

  // Closing thank you / links bar
  addGlassCard(s, { x: 0.65, y: 5.32, w: 12.06, h: 1.32, borderColor: C.cyan, fillColor: '050D22', transparency: 22 });
  trackText(s, 'Thank You — Explore Nexora-AI Live', {
    x: 0.95,
    y: 5.5,
    w: 7.5,
    h: 0.42,
    fontFace: FONT,
    fontSize: 20,
    bold: true,
    color: C.white,
  });
  trackText(
    s,
    'Shared App: https://ais-pre-4m27yukq6hpyd6rdez2xbt-934609824588.asia-east1.run.app\nDeliverables Included: Live Web App  ·  Read-Only HTTP 403 Firewall  ·  Markdown/JSON Exports  ·  This 12-Slide PPTX Deck',
    {
      x: 0.95,
      y: 5.95,
      w: 9.2,
      h: 0.56,
      fontFace: MONO,
      fontSize: 9.2,
      color: C.cyan,
      lineSpacingMultiple: 1.35,
    },
  );
  addPill(s, { x: 10.25, y: 5.75, w: 2.15, h: 0.42, text: 'NEXORA-AI · 2026', color: C.emerald, fill: '041C16' });

  s.addNotes(
    'Thank you for exploring Nexora-AI. We are excited to scale this read-only multi-agent diagnosis engine into Level 2 with production OpenTelemetry connectors and human-in-the-loop runbook automation.',
  );
}

await pptx.writeFile({ fileName: OUT_FILE });
const stat = fs.statSync(OUT_FILE);
console.log(`Generated: ${OUT_FILE}`);
console.log(`Size: ${(stat.size / (1024 * 1024)).toFixed(2)} MB`);
console.log(`Slides: 12`);
console.log(`Total visible slide words: ${wordCount}`);
