# Sentinel AI DoorCam

100% client-side Smart AI DoorCam web application built with **Next.js (TypeScript + Tailwind CSS)** and **on-device browser AI (`@vladmandic/face-api`)** — **no backend server required**.

## Features

- **Zero-Backend Browser AI**: Runs face detection (`TinyFaceDetector`), 68-point landmarks (`FaceLandmark68Net`), and 128-D face recognition (`FaceRecognitionNet`) directly inside your browser from local model weights in `frontend/public/models/`.
- **Live Browser Webcam Monitoring**: Stream directly from your laptop or USB webcam (`getUserMedia`) with real-time bounding boxes, facial landmarks, motion indicator, and scan interval controls.
- **Known vs. Unknown Visitor Recognition**: Enroll family, friends, delivery couriers, staff, or VIPs via live webcam snapshot or photo upload, and add extra angles to improve recognition accuracy.
- **Local IndexedDB Storage**: Known faces, 128-D embeddings, visitor event history, snapshots, and settings persist locally in your browser's `IndexedDB` and `localStorage`.
- **Smart Doorbell & Alerts**: Cooldown-deduplicated visitor logging, synthesized browser doorbell chime, and one-click **Identify & Enroll** from unknown visitor snapshots.

## Quick Start

From the project root:

```powershell
.\start-dev.ps1
```

Or run directly:

```powershell
cd frontend
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser and click **Start Live Webcam**.
