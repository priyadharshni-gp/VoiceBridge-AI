# VoiceBridge AI

### Speak naturally. Get things done.

VoiceBridge AI is a multilingual, voice-based AI assistant designed to help people complete everyday tasks using natural language.

Users can speak or type in their preferred language and get assistance with understanding documents, creating complaint letters, and drafting professional emails.

## Features

- **Multilingual Voice Interaction:** Communicate using Tamil, English, and Hindi.
- **AI Conversations:** Ask questions and receive helpful AI-generated responses.
- **Document Understanding:** Upload PDF, JPG, and PNG files to understand their contents and ask questions about them.
- **Complaint Letter Generation:** Create complaint letters through a conversational process.
- **Email Drafting:** Generate professional emails by simply describing what you need.
- **Edit Drafts:** Modify generated complaint letters and emails.
- **Text-to-Speech:** Listen to AI responses using audio output.
- **Voice Input:** Speak naturally instead of typing.
- **Conversation History:** Save, reopen, and manage previous conversations in one place.
- **Dark Dashboard:** A modern, responsive interface designed for a comfortable user experience.

## Problem Statement

Many people find it difficult to understand official documents, write formal complaint letters, and draft professional emails.

Language barriers and complicated writing processes can make these everyday tasks challenging.

## Our Solution

VoiceBridge AI makes these tasks easier through a conversational AI interface.

Users can simply speak or type their requirements. The application understands their requests and helps them complete tasks with AI-generated responses, documents, and audio output.

## Technology Stack

**Frontend**
- React.js
- Vite
- JavaScript
- CSS

**Backend**
- Python
- FastAPI

**AI and Voice Technologies**
- Google Gemini API
- Sarvam AI
- Browser Speech Recognition
- Browser Speech Synthesis

**Storage**
- Browser Local Storage

## Main Modules

### 1. AI Chat
Allows users to interact with the AI assistant through voice or text.

### 2. Document Understanding
Accepts PDF, JPG, and PNG documents and provides explanations and answers based on the uploaded content.

### 3. Complaint Letter Generator
Collects the required details conversationally and generates a structured complaint letter.

### 4. Email Drafting Assistant
Creates professional email drafts based on the user's instructions.

### 5. Conversation Management
Keeps previous conversations together so users can reopen and continue their work.

## Project Structure

```text
VoiceBridge/
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── Sidebar.jsx
│   └── package.json
│
├── backend/
│   ├── main.py
│   └── .env
│
└── README.md
```

## Installation and Setup

### Prerequisites

- Python 3.12 or later
- Node.js and npm
- Google Gemini API key
- Sarvam AI API key

### 1. Clone the Repository

```bash
git clone https://github.com/priyadharshni-gp/VoiceBridge-AI.git
cd VoiceBridge-AI
```

### 2. Start the Backend

Open a terminal and navigate to the backend folder.

```bash
cd backend
```

Create and activate a Python virtual environment.

**Windows PowerShell:**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install the required Python packages using the project's dependency file:

```bash
pip install -r requirements.txt
```

Create a `.env` file inside the backend folder and add your API keys:

```env
GEMINI_API_KEY=your_gemini_api_key
SARVAM_API_KEY=your_sarvam_api_key
```

Start the backend server:

```bash
python -m uvicorn main:app
```

Backend address:

`http://127.0.0.1:8000`

### 3. Start the Frontend

Open another terminal and navigate to the frontend folder.

```bash
cd frontend
npm install
npm run dev
```

Open the application in your browser:

`http://localhost:5173`

## Future Enhancements

- Support for additional Indian languages.
- Improved document processing capabilities.
- More accessibility features.
- Enhanced voice recognition and response accuracy.
- Cloud-based conversation synchronization.

## Project Goal

Our goal is to make everyday digital tasks simpler and more accessible by allowing people to interact with technology naturally through their own voice.

**VoiceBridge AI — Your voice, your language, your digital assistant.**