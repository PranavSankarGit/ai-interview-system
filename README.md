# AI Interview Preparation System with Performance Analysis & 3D Speaking AI Avatar

An intelligent web-based mock interview platform built with **Node.js**, **SQLite (`node:sqlite`)**, **HTML/CSS/JS**, **Three.js 3D Avatar**, and **Web Speech API** (Text-to-Speech lip-sync + Microphone Speech-to-Text).

## Features
- **3D Speaking AI Avatar Room (`public/js/avatar3d.js`)**: Expressive Three.js 3D interviewer with real-time lip-sync driven by speech cadence, eye blinking, gaze tracking, idle breathing, state expressions (`speaking`, `listening`, `thinking`, `happy`), voice/speed controls, live captions, and optional self-webcam preview.
- **Voice & Text Interview Practice (`public/js/speech.js`, `public/js/interviewRoom.js`)**: Answer aloud using your browser microphone (`SpeechRecognition`) or type responses, with per-question timer and instant evaluation.
- **Dual AI Engine (`src/aiEngine.js`)**: Works out-of-the-box using the built-in **Smart Offline Evaluation Engine**, or plugs into **Google Gemini** / **OpenAI** APIs via `.env` or the in-app **Settings** page.
- **Full Performance Analytics Dashboard**: Live KPIs, Performance Donut, Performance Trend chart, Recent & Upcoming Interviews, AI Tips, Practice Question Bank, Knowledge Base, Bookmarks, and AI Resume Review.
- **Persistent SQLite Storage (`src/db.js`)**: Stores users, interview sessions, per-question evaluations, bookmarks, and resume reviews in `data/ai_interview.db` (seeded with demo account `akash` / `Demo@123`).

## Quick Start
1. Open a terminal in this folder (`C:\Users\pranav sankar\PROJECT\AI_Interview`):
   ```bash
   node server.js
   ```
2. Open your browser to `http://localhost:3000`.
3. Click **Quick Demo Login (Akash)** or create a new account.
