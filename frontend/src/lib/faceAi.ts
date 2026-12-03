import type { AnalyzeFrameResponse, DetectedFace, FaceBBox, KnownFaceRecord } from "@/types/doorcam";

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoaded = false;
let modelsLoadingPromise: Promise<void> | null = null;
let prevGraySample: Uint8ClampedArray | null = null;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api");
  }
  return faceApiPromise;
}

export function areBrowserModelsLoaded(): boolean {
  return modelsLoaded;
}

export async function ensureBrowserFaceModels(): Promise<boolean> {
  if (modelsLoaded) return true;
  if (modelsLoadingPromise) {
    await modelsLoadingPromise;
    return modelsLoaded;
  }

  modelsLoadingPromise = (async () => {
    const faceapi = await getFaceApi();
    const modelUrl = "/models";
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
      faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl),
      faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
    ]);
    modelsLoaded = true;
  })();

  try {
    await modelsLoadingPromise;
    return true;
  } catch (err) {
    modelsLoadingPromise = null;
    throw err;
  }
}

async function blobToCanvas(blob: Blob, maxWidth = 960): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not create canvas context.");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

function computeMotionScore(canvas: HTMLCanvasElement): number {
  const w = 64;
  const h = 48;
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const ctx = small.getContext("2d");
  if (!ctx) return 0;
  ctx.drawImage(canvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    gray[i] = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
  }
  if (!prevGraySample) {
    prevGraySample = gray;
    return 0;
  }
  let changed = 0;
  for (let i = 0; i < gray.length; i++) {
    if (Math.abs(gray[i] - prevGraySample[i]) > 22) {
      changed++;
    }
  }
  prevGraySample = gray;
  return Number((changed / gray.length).toFixed(4));
}

function cropFaceDataUrl(canvas: HTMLCanvasElement, bbox: FaceBBox, padding = 0.28): string {
  const padW = Math.round(bbox.width * padding);
  const padH = Math.round(bbox.height * padding);
  const x = Math.max(0, bbox.x - padW);
  const y = Math.max(0, bbox.y - padH);
  const w = Math.min(canvas.width - x, bbox.width + padW * 2);
  const h = Math.min(canvas.height - y, bbox.height + padH * 2);

  const crop = document.createElement("canvas");
  crop.width = Math.max(1, w);
  crop.height = Math.max(1, h);
  const ctx = crop.getContext("2d");
  if (!ctx) return canvas.toDataURL("image/jpeg", 0.84);
  ctx.drawImage(canvas, x, y, w, h, 0, 0, crop.width, crop.height);
  return crop.toDataURL("image/jpeg", 0.86);
}

function averagePoint(pts: { x: number; y: number }[]): number[] {
  if (pts.length === 0) return [0, 0];
  const sx = pts.reduce((acc, p) => acc + p.x, 0);
  const sy = pts.reduce((acc, p) => acc + p.y, 0);
  return [Math.round(sx / pts.length), Math.round(sy / pts.length)];
}

function euclideanDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export async function extractPrimaryFaceFromBlob(blob: Blob): Promise<{
  bbox: FaceBBox;
  embedding: number[];
  thumbnailDataUrl: string;
}> {
  await ensureBrowserFaceModels();
  const faceapi = await getFaceApi();
  const canvas = await blobToCanvas(blob);
  const detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.42 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length === 0) {
    throw new Error("No face detected in the provided image. Please face the camera clearly.");
  }

  const primary = detections.reduce((best, cur) =>
    cur.detection.box.area > best.detection.box.area ? cur : best
  );

  const box = primary.detection.box;
  const bbox: FaceBBox = {
    x: Math.max(0, Math.round(box.x)),
    y: Math.max(0, Math.round(box.y)),
    width: Math.max(1, Math.round(box.width)),
    height: Math.max(1, Math.round(box.height)),
  };

  return {
    bbox,
    embedding: Array.from(primary.descriptor),
    thumbnailDataUrl: cropFaceDataUrl(canvas, bbox),
  };
}

export async function detectAndRecognizeBlob(
  blob: Blob,
  knownRecords: KnownFaceRecord[],
  similarityThreshold: number
): Promise<{
  analysis: Omit<AnalyzeFrameResponse, "logged_events">;
  snapshotDataUrl: string;
}> {
  const started = performance.now();
  await ensureBrowserFaceModels();
  const faceapi = await getFaceApi();
  const canvas = await blobToCanvas(blob);
  const motionScore = computeMotionScore(canvas);

  const detections = await faceapi
    .detectAllFaces(
      canvas,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 })
    )
    .withFaceLandmarks()
    .withFaceDescriptors();

  const faces: DetectedFace[] = detections.map((det) => {
    const box = det.detection.box;
    const bbox: FaceBBox = {
      x: Math.max(0, Math.round(box.x)),
      y: Math.max(0, Math.round(box.y)),
      width: Math.max(1, Math.round(box.width)),
      height: Math.max(1, Math.round(box.height)),
    };

    const leftEye = averagePoint(det.landmarks.getLeftEye());
    const rightEye = averagePoint(det.landmarks.getRightEye());
    const nose = averagePoint(det.landmarks.getNose());
    const mouth = det.landmarks.getMouth();
    const leftMouth = mouth[0] ? [Math.round(mouth[0].x), Math.round(mouth[0].y)] : nose;
    const rightMouth = mouth[6] ? [Math.round(mouth[6].x), Math.round(mouth[6].y)] : nose;

    let bestSimilarity = 0;
    let bestRecord: KnownFaceRecord | null = null;

    for (const rec of knownRecords) {
      for (const emb of rec.embeddings) {
        if (emb.length !== det.descriptor.length) continue;
        const dist = euclideanDistance(det.descriptor, emb);
        const similarity = Math.max(0, Math.min(1, 1 - dist));
        if (similarity > bestSimilarity) {
          bestSimilarity = similarity;
          bestRecord = rec;
        }
      }
    }

    if (bestRecord && bestSimilarity >= similarityThreshold) {
      return {
        bbox,
        landmarks: [leftEye, rightEye, nose, leftMouth, rightMouth],
        detection_score: Number(det.detection.score.toFixed(3)),
        status: "known",
        person_id: bestRecord.id,
        person_name: bestRecord.name,
        person_role: bestRecord.role,
        confidence: Number(bestSimilarity.toFixed(3)),
        thumbnail_path: bestRecord.thumbnail_path,
      };
    }

    return {
      bbox,
      landmarks: [leftEye, rightEye, nose, leftMouth, rightMouth],
      detection_score: Number(det.detection.score.toFixed(3)),
      status: "unknown",
      person_id: null,
      person_name: "Unknown Visitor",
      person_role: null,
      confidence: Number(bestSimilarity.toFixed(3)),
      thumbnail_path: null,
    };
  });

  const latencyMs = Number((performance.now() - started).toFixed(1));
  const snapshotDataUrl = canvas.toDataURL("image/jpeg", 0.82);

  return {
    analysis: {
      engine_mode: "browser_face_api",
      frame_width: canvas.width,
      frame_height: canvas.height,
      motion_score: motionScore,
      latency_ms: latencyMs,
      faces,
    },
    snapshotDataUrl,
  };
}
