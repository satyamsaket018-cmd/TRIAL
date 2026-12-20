import type { ImageQualityReport, QualityGateStatus } from '../types/copilot';

// Real client-side HTML5 Canvas image quality analyzer:
// - 2D discrete Laplacian variance for motion/focus blur detection
// - Mean luminance for dark/overexposed exposure detection
// - Luminance standard deviation for low contrast detection
// - Specular glare fraction (> 248 luminance)
// - Pixel resolution check
export const IMAGE_QUALITY_THRESHOLDS = {
  minWidth: 480,
  minHeight: 320,
  blurLaplacianFail: 350, // Calibrated on 360px-max downscaled field photos (sharp: 900-1500+, blurred: < 300)
  brightnessMin: 52,
  brightnessMax: 218,
  contrastMin: 26,
  glarePctMax: 16,
};

function computeStatsFromImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  origWidth: number,
  origHeight: number
): ImageQualityReport {
  const n = w * h;
  const gray = new Float32Array(n);
  let sum = 0;
  let glareCount = 0;

  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = lum;
    sum += lum;
    if (lum >= 248) glareCount++;
  }

  const meanBrightness = sum / n;
  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = gray[i] - meanBrightness;
    varSum += d * d;
  }
  const contrastStdDev = Math.sqrt(varSum / n);
  const glarePct = (glareCount / n) * 100;

  // Discrete 3x3 Laplacian: [0,1,0; 1,-4,1; 0,1,0]
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const lap =
        gray[idx - w] +
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx + w] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const laplacianVariance =
    lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;

  // Map variance to intuitive 0-100 score (log-scaled curve for field photos)
  const sharpnessScore = Math.max(
    0,
    Math.min(100, Math.round((Math.log10(laplacianVariance + 1) / Math.log10(900)) * 100))
  );

  const reasons: string[] = [];
  let gate: QualityGateStatus = 'PASS';

  if (origWidth < IMAGE_QUALITY_THRESHOLDS.minWidth || origHeight < IMAGE_QUALITY_THRESHOLDS.minHeight) {
    gate = 'REJECT_LOW_RES';
    reasons.push(`Low resolution (${origWidth}×${origHeight}px, minimum ${IMAGE_QUALITY_THRESHOLDS.minWidth}×${IMAGE_QUALITY_THRESHOLDS.minHeight}px)`);
  }
  if (meanBrightness < IMAGE_QUALITY_THRESHOLDS.brightnessMin) {
    if (gate === 'PASS') gate = 'REJECT_DARK';
    reasons.push(`Underexposed / too dark (mean luminance ${meanBrightness.toFixed(0)} < ${IMAGE_QUALITY_THRESHOLDS.brightnessMin})`);
  } else if (meanBrightness > IMAGE_QUALITY_THRESHOLDS.brightnessMax) {
    if (gate === 'PASS') gate = 'REJECT_OVEREXPOSED';
    reasons.push(`Overexposed / washed out (mean luminance ${meanBrightness.toFixed(0)} > ${IMAGE_QUALITY_THRESHOLDS.brightnessMax})`);
  }
  if (laplacianVariance < IMAGE_QUALITY_THRESHOLDS.blurLaplacianFail) {
    if (gate === 'PASS') gate = 'REJECT_BLURRED';
    reasons.push(`Severe blur / low focus (Laplacian variance ${laplacianVariance.toFixed(1)} < ${IMAGE_QUALITY_THRESHOLDS.blurLaplacianFail})`);
  }
  if (glarePct > IMAGE_QUALITY_THRESHOLDS.glarePctMax) {
    if (gate === 'PASS') gate = 'REJECT_GLARE';
    reasons.push(`Excessive flash/sun glare (${glarePct.toFixed(1)}% blown highlights > ${IMAGE_QUALITY_THRESHOLDS.glarePctMax}%)`);
  }
  if (contrastStdDev < IMAGE_QUALITY_THRESHOLDS.contrastMin && gate === 'PASS') {
    gate = 'WARN_LOW_CONTRAST';
    reasons.push(`Low contrast (std dev ${contrastStdDev.toFixed(1)} < ${IMAGE_QUALITY_THRESHOLDS.contrastMin}) — text labels may be faint`);
  }

  const guidance = buildGuidance(gate);

  return {
    width: origWidth,
    height: origHeight,
    laplacianVariance: Number(laplacianVariance.toFixed(1)),
    meanBrightness: Number(meanBrightness.toFixed(1)),
    contrastStdDev: Number(contrastStdDev.toFixed(1)),
    glarePct: Number(glarePct.toFixed(1)),
    sharpnessScore,
    gate,
    reasons: reasons.length > 0 ? reasons : ['Sharpness, exposure, and contrast within acceptable inspection thresholds.'],
    guidance,
    analyzedAt: new Date().toISOString(),
  };
}

function buildGuidance(gate: QualityGateStatus) {
  switch (gate) {
    case 'REJECT_BLURRED':
      return {
        en: 'Image is too blurred to read reliably. Hold phone steady with both hands, tap the meter/label to focus, and retake photo.',
        hinglish: 'Photo bahut blur hai, reading clear nahi dikh rahi. Phone ko dono haath se steady pakdein, label pe tap karke focus karein aur dubara photo lein.',
        hi: 'फोटो बहुत धुंधली है। फोन को स्थिर पकड़ें, लेबल पर टैप करके फोकस करें और दोबारा फोटो लें।',
      };
    case 'REJECT_DARK':
      return {
        en: 'Image is too dark. Turn on ambient lighting or torch angled from the side (avoid direct reflection) and retake.',
        hinglish: 'Photo mein andhera hai. Light ON karein ya side se torch lagakar dubara photo lein (seedhi flash glare mat daalein).',
        hi: 'फोटो बहुत अंधेरी है। लाइट चालू करें या साइड से टॉर्च लगाकर दोबारा फोटो लें।',
      };
    case 'REJECT_OVEREXPOSED':
    case 'REJECT_GLARE':
      return {
        en: 'Strong glare or overexposure obscures labels. Tilt camera slightly off-axis and disable flash, then retake.',
        hinglish: 'Photo pe zyada glare/chamak hai. Camera thoda angle pe rakhein aur flash band karke dubara photo lein.',
        hi: 'फोटो में तेज चमक/ग्लेयर है। फ्लैश बंद करें और थोड़ा कोण बदलकर दोबारा फोटो लें।',
      };
    case 'REJECT_LOW_RES':
      return {
        en: 'Image resolution is too small for inspection evidence. Capture directly with device camera instead of compressed forward.',
        hinglish: 'Photo ki quality/resolution bahut kam hai. WhatsApp forward nahi, seedha camera se photo lein.',
        hi: 'फोटो का रेज़ोल्यूशन बहुत कम है। कृपया सीधे कैमरे से साफ फोटो लें।',
      };
    case 'WARN_LOW_CONTRAST':
      return {
        en: 'Image is usable with caution — contrast is low. Please verify any numbers manually or take a closer photo.',
        hinglish: 'Photo mein contrast kam hai. Numbers manually verify karein ya thoda paas se photo lein.',
        hi: 'फोटो में कॉन्ट्रास्ट कम है। कृपया अंक मैन्युअली जाँचें या पास से दूसरी फोटो लें।',
      };
    default:
      return {
        en: 'Image quality check passed. Evidence is clear enough for field record linkage.',
        hinglish: 'Photo quality check pass ho gaya. Evidence record ke liye clear hai.',
        hi: 'फोटो गुणवत्ता जांच सफल। साक्ष्य रिकॉर्ड के लिए स्पष्ट है।',
      };
  }
}

export async function analyzeImageQuality(src: string): Promise<ImageQualityReport> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const targetMax = 360;
      const scale = Math.min(1, targetMax / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(32, Math.round(img.naturalWidth * scale));
      const h = Math.max(32, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      resolve(computeStatsFromImageData(imageData.data, w, h, img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => reject(new Error(`Unable to load image for quality analysis: ${src}`));
    img.src = src;
  });
}

// Synthetic test-helper: generates a genuinely blurred/dim data URL from any existing image
// so the user/stress-suite can ALWAYS test real Laplacian blur rejection even offline.
export async function generateBlurredVariant(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const w = 640;
      const h = Math.round((img.naturalHeight / img.naturalWidth) * w) || 480;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas context unavailable'));

      // Heavy defocus + motion smear + dim exposure + glare spot
      ctx.fillStyle = '#2b2d30';
      ctx.fillRect(0, 0, w, h);
      ctx.filter = 'blur(9px) brightness(0.62) contrast(0.65)';
      ctx.drawImage(img, -14, 0, w + 28, h);
      ctx.globalAlpha = 0.45;
      ctx.drawImage(img, 10, 3, w, h);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;

      const grad = ctx.createRadialGradient(w * 0.52, h * 0.46, 12, w * 0.52, h * 0.46, 130);
      grad.addColorStop(0, 'rgba(255,255,255,0.92)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.28)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => reject(new Error('Failed to load base image for blur simulation'));
    img.src = src;
  });
}

// Compute quality directly from a synthetic offscreen buffer (for deterministic unit tests)
export function createSyntheticTestReport(kind: 'sharp' | 'blurred' | 'dark'): ImageQualityReport {
  const w = 160;
  const h = 120;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let lum = 128;
      if (kind === 'sharp') {
        // High-frequency crisp edge pattern (simulating readable label text)
        lum = ((Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0) ? 210 : 45;
      } else if (kind === 'blurred') {
        // Smooth low-frequency gradient (simulating motion blur)
        lum = 115 + Math.sin(x / 22) * 14 + Math.cos(y / 28) * 10;
      } else {
        lum = 22 + ((x * y) % 10);
      }
      const idx = (y * w + x) * 4;
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = lum;
      data[idx + 3] = 255;
    }
  }
  return computeStatsFromImageData(data, w, h, 1280, 960);
}
