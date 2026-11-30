
import os
import base64
import tempfile
import time

from typing import Literal

from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from google import genai
from sarvamai import SarvamAI


# --------------------------------------------------
# 1. LOAD API KEYS
# --------------------------------------------------

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY")

if not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY is missing from .env")

if not SARVAM_API_KEY:
    raise RuntimeError("SARVAM_API_KEY is missing from .env")

gemini_client = genai.Client(api_key=GEMINI_API_KEY)

sarvam_client = SarvamAI(
    api_subscription_key=SARVAM_API_KEY
)


# --------------------------------------------------
# 2. FASTAPI APPLICATION
# --------------------------------------------------

app = FastAPI(
    title="VoiceBridge AI",
    version="1.4"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------
# 3. LANGUAGE SETTINGS
# --------------------------------------------------

LANGUAGE_NAMES = {
    "ta-IN": "Tamil",
    "en-IN": "English",
    "hi-IN": "Hindi",
    "Tamil": "Tamil",
    "English": "English",
    "Hindi": "Hindi",
}

LANGUAGE_RULES = {
    "Tamil": (
        "Respond completely in natural Tamil using Tamil script. "
        "Do not write Tamil using English letters. "
        "Avoid unnecessary English words."
    ),
    "English": (
        "Respond in simple, clear and natural English. "
        "Use easy-to-understand sentences."
    ),
    "Hindi": (
        "Respond completely in natural Hindi using Devanagari script. "
        "Avoid unnecessary English words."
    ),
}


# --------------------------------------------------
# 4. GEMINI MODEL SETTINGS
# --------------------------------------------------

CHAT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-3.1-flash-lite",
]

DOCUMENT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-3.1-flash-lite",
]


# --------------------------------------------------
# 5. FILE SETTINGS
# --------------------------------------------------

ALLOWED_FILES = {
    ".pdf",
    ".jpg",
    ".jpeg",
    ".png",
}

MAX_FILE_SIZE = 10 * 1024 * 1024


# --------------------------------------------------
# 6. REQUEST MODELS
# --------------------------------------------------

class ChatHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    message: str
    language: str = "en-IN"
    history: list[ChatHistoryMessage] = Field(
        default_factory=list
    )


class ComplaintRequest(BaseModel):
    message: str
    language: str = "en-IN"
    history: list[ChatHistoryMessage] = Field(
        default_factory=list
    )


class EmailRequest(BaseModel):
    message: str
    language: str = "en-IN"
    history: list[ChatHistoryMessage] = Field(
        default_factory=list
    )


class TTSRequest(BaseModel):
    text: str
    language: str = "ta-IN"


# --------------------------------------------------
# 7. HELPER FUNCTIONS
# --------------------------------------------------

def get_language_name(language: str) -> str:

    language_name = LANGUAGE_NAMES.get(language)

    if not language_name:
        raise HTTPException(
            status_code=400,
            detail="Unsupported language."
        )

    return language_name


def is_temporary_error(error: Exception) -> bool:

    error_message = str(error).upper()

    temporary_indicators = [
        "503",
        "UNAVAILABLE",
        "429",
        "RESOURCE_EXHAUSTED",
        "500",
        "INTERNAL",
        "TIMEOUT",
    ]

    return any(
        indicator in error_message
        for indicator in temporary_indicators
    )


# --------------------------------------------------
# 8. GEMINI CHAT WITH MODEL FALLBACK
# --------------------------------------------------

def generate_chat_answer(prompt: str) -> str:

    last_error = None

    for model in CHAT_MODELS:

        for attempt in range(2):

            try:

                print(
                    f"Trying chat model: {model}, "
                    f"attempt: {attempt + 1}"
                )

                response = gemini_client.models.generate_content(
                    model=model,
                    contents=prompt
                )

                if response.text:
                    return response.text.strip()

                raise Exception(
                    "Gemini returned an empty response."
                )

            except Exception as error:

                last_error = error

                print(
                    f"Chat model error ({model}): {error}"
                )

                if is_temporary_error(error) and attempt == 0:
                    time.sleep(2)
                    continue

                break

    print("All chat models failed:", last_error)

    if last_error:

        if is_temporary_error(last_error):
            raise HTTPException(
                status_code=503,
                detail=(
                    "AI service is temporarily busy. "
                    "Please try again."
                )
            )

    raise HTTPException(
        status_code=502,
        detail="Unable to generate an AI response."
    )


# --------------------------------------------------
# 9. GEMINI DOCUMENT UNDERSTANDING
# --------------------------------------------------

def generate_document_answer(
    prompt: str,
    uploaded_file
) -> str:

    last_error = None

    for model in DOCUMENT_MODELS:

        for attempt in range(2):

            try:

                print(
                    f"Trying document model: {model}, "
                    f"attempt: {attempt + 1}"
                )

                response = gemini_client.models.generate_content(
                    model=model,
                    contents=[
                        prompt,
                        uploaded_file
                    ]
                )

                if response.text:
                    return response.text.strip()

                raise Exception(
                    "Gemini returned an empty document response."
                )

            except Exception as error:

                last_error = error

                print(
                    f"Document model error ({model}): {error}"
                )

                if is_temporary_error(error) and attempt == 0:
                    time.sleep(2)
                    continue

                break

    print("All document models failed:", last_error)

    if last_error:

        if is_temporary_error(last_error):
            raise HTTPException(
                status_code=503,
                detail=(
                    "AI document service is temporarily busy. "
                    "Please try again."
                )
            )

    raise HTTPException(
        status_code=502,
        detail="Unable to understand this document."
    )


# --------------------------------------------------
# 10. HOME ROUTE
# --------------------------------------------------

@app.get("/")
def home():

    return {
        "message": "VoiceBridge AI backend is running!",
        "version": "1.4"
    }


# --------------------------------------------------
# 11. HEALTH CHECK
# --------------------------------------------------

@app.get("/health")
def health():

    return {
        "status": "healthy",
        "message": "VoiceBridge AI is ready"
    }

# --------------------------------------------------
# 12. CHAT ROUTE WITH CONVERSATION MEMORY
# --------------------------------------------------

@app.post("/chat")
def chat(request: ChatRequest):

    user_message = request.message.strip()

    if not user_message:
        raise HTTPException(
            status_code=400,
            detail="Please provide a message."
        )

    language_name = get_language_name(request.language)
    language_instruction = LANGUAGE_RULES[language_name]

    recent_history = request.history[-20:]

    history_text = ""

    for item in recent_history:

        if item.role == "user":
            speaker = "USER"
        else:
            speaker = "VOICEBRIDGE AI"

        history_text += f"{speaker}: {item.content}\n"

    if not history_text:
        history_text = "This is the beginning of the conversation."

    prompt = f"""
You are VoiceBridge AI, a helpful multilingual
voice-first everyday life assistant.

Your purpose is to help people complete everyday
tasks using natural conversations.

RESPONSE LANGUAGE:
{language_instruction}

CONVERSATION RULES:

1. Remember the information shared earlier.
2. Use previous messages when answering.
3. Never ask users to repeat information already provided.
4. Understand the entire conversation.
5. Ask only one useful follow-up question at a time.
6. Use simple, friendly and natural language.
7. Help users understand problems and suggest practical steps.
8. If users want a complaint letter or email, collect details
   and prepare a complete draft.
9. Never claim to submit complaints, send emails, make payments
   or perform external actions unless actually performed.
10. Keep answers suitable for spoken conversation.

PREVIOUS CONVERSATION:

{history_text}

LATEST USER MESSAGE:

{user_message}

Respond naturally using the relevant conversation details.
"""

    answer = generate_chat_answer(prompt)

    return {
        "user_message": user_message,
        "language": request.language,
        "reply": answer,
    }


# --------------------------------------------------
# 13. COMPLAINT LETTER GENERATION ROUTE
# --------------------------------------------------

@app.post("/complaint")
def create_complaint(request: ComplaintRequest):

    user_message = request.message.strip()

    if not user_message:
        raise HTTPException(
            status_code=400,
            detail="Please describe your complaint."
        )

    language_name = get_language_name(request.language)
    language_instruction = LANGUAGE_RULES[language_name]

    recent_history = request.history[-20:]

    history_text = ""

    for item in recent_history:

        if item.role == "user":
            speaker = "USER"
        else:
            speaker = "VOICEBRIDGE AI"

        history_text += f"{speaker}: {item.content}\n"

    if not history_text:
        history_text = (
            "This is the beginning of the complaint conversation."
        )

    prompt = f"""
You are VoiceBridge AI, a helpful complaint letter
preparation assistant.

Your task is to help the user prepare a clear,
polite and professional complaint letter.

RESPONSE LANGUAGE:
{language_instruction}

CONVERSATION HISTORY:

{history_text}

LATEST USER MESSAGE:

{user_message}

INSTRUCTIONS:

1. Understand the user's complaint carefully.
2. Remember all details shared earlier.
3. Never ask users to repeat information.
4. Collect important details when necessary, such as:
   - What happened?
   - Which company or department is involved?
   - When did the problem happen?
   - What solution does the user want?
5. Ask only ONE important follow-up question at a time.
6. Do not ask for unnecessary personal information.
7. If enough information is available, prepare a complete
   and professional complaint letter.
8. Include a subject, recipient, problem description,
   relevant details, requested solution and polite closing.
9. Use placeholders for missing details.
10. Keep the letter easy to understand and ready to review.
11. If the user is still providing information, continue
    asking questions instead of generating an incomplete letter.
12. Never claim that the complaint has been sent or submitted.
13. Respond completely in the selected language.

Now respond to the user's latest message.
"""

    answer = generate_chat_answer(prompt)

    return {
        "user_message": user_message,
        "language": request.language,
        "reply": answer,
    }


# --------------------------------------------------
# 14. EMAIL DRAFT GENERATION ROUTE
# --------------------------------------------------

@app.post("/email")
def create_email(request: EmailRequest):

    user_message = request.message.strip()

    if not user_message:
        raise HTTPException(
            status_code=400,
            detail="Please describe the email you want to write."
        )

    language_name = get_language_name(request.language)
    language_instruction = LANGUAGE_RULES[language_name]

    # Keep only the latest 20 conversation messages
    recent_history = request.history[-20:]

    # Convert conversation history into readable text
    history_text = ""

    for item in recent_history:

        if item.role == "user":
            speaker = "USER"
        else:
            speaker = "VOICEBRIDGE AI"

        history_text += f"{speaker}: {item.content}\n"

    if not history_text:
        history_text = (
            "This is the beginning of the email conversation."
        )

    prompt = f"""
You are VoiceBridge AI, a helpful professional email
drafting assistant.

Your task is to help users create clear, polite,
well-structured and professional emails through
a natural conversation.

RESPONSE LANGUAGE:
{language_instruction}

CONVERSATION HISTORY:

{history_text}

LATEST USER MESSAGE:

{user_message}

INSTRUCTIONS:

1. Understand what kind of email the user wants to write.

2. Remember all information shared earlier in the
   conversation. Never ask the user to repeat details.

3. Collect important information when necessary, such as:

   - Who is the email for?
   - What is the purpose of the email?
   - What information should be included?
   - Is there a date, deadline or other important detail?
   - What tone should the email have?

4. Ask only ONE important follow-up question at a time.

5. Do not ask unnecessary questions if the user has
   already provided enough information.

6. Do not request private information unless it is
   genuinely needed for the email.

7. If enough information is available, generate a
   complete professional email draft.

8. The final email must contain:

   Subject: A suitable and clear email subject.

   Email body:
   - Appropriate greeting.
   - Clear explanation of the purpose.
   - All relevant details provided by the user.
   - Polite closing.
   - A sender name placeholder if the name is unknown.

9. Use placeholders for missing details instead of
   inventing names, dates, facts or contact information.

10. Match the tone requested by the user. If no tone
    is specified, use a polite and professional tone.

11. Make the email easy to read, copy and edit.

12. If the user is still providing information, ask
    the next useful question instead of generating
    an incomplete email.

13. When the email is ready, clearly label the subject
    and email body so the user can identify and copy them.

14. Never claim that an email has been sent.

15. Respond completely in the selected language.

Now respond to the user's latest message.
"""

    answer = generate_chat_answer(prompt)

    return {
        "user_message": user_message,
        "language": request.language,
        "reply": answer,
    }


# --------------------------------------------------
# 15. DOCUMENT UNDERSTANDING ROUTE
# --------------------------------------------------

@app.post("/document")
async def understand_document(
    file: UploadFile = File(...),
    question: str = Form(
        "Please explain this document in simple language."
    ),
    language: str = Form("en-IN")
):

    language_name = get_language_name(language)

    filename = file.filename or "document"
    extension = os.path.splitext(filename)[1].lower()

    if extension not in ALLOWED_FILES:
        raise HTTPException(
            status_code=400,
            detail="Only PDF, JPG and PNG files are supported."
        )

    file_content = await file.read()

    if not file_content:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty."
        )

    if len(file_content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail="File size must not exceed 10 MB."
        )

    # Validate actual file signature
    if extension == ".pdf":
        valid_file = file_content.startswith(b"%PDF")

    elif extension in [".jpg", ".jpeg"]:
        valid_file = file_content.startswith(b"\xff\xd8\xff")

    elif extension == ".png":
        valid_file = file_content.startswith(
            b"\x89PNG\r\n\x1a\n"
        )

    else:
        valid_file = False

    if not valid_file:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file does not match its file type."
        )

    temporary_path = None
    gemini_file = None

    try:

        with tempfile.NamedTemporaryFile(
            delete=False,
            suffix=extension
        ) as temporary_file:

            temporary_file.write(file_content)
            temporary_path = temporary_file.name

        print("Uploading document to Gemini...")

        gemini_file = gemini_client.files.upload(
            file=temporary_path
        )

        language_instruction = LANGUAGE_RULES[language_name]

        prompt = f"""
You are VoiceBridge AI, a helpful document understanding assistant.

The user uploaded a document and wants to understand it.

USER'S QUESTION:
{question}

RESPONSE LANGUAGE:
{language_instruction}

INSTRUCTIONS:

1. Carefully examine the uploaded document.
2. Explain important information in simple language.
3. Identify important dates, amounts, names and instructions.
4. Explain difficult terms in an easy way.
5. If it is a bill, explain the charges and total amount.
6. If it is a notice, explain what the user needs to do.
7. Do not invent information that is not visible.
8. Mention anything unclear or unreadable.
9. Give a helpful and easy-to-understand response.
10. Use the requested language consistently.
"""

        print("Generating document explanation...")

        answer = generate_document_answer(
            prompt,
            gemini_file
        )

        return {
            "filename": filename,
            "language": language,
            "answer": answer,
        }

    except HTTPException:
        raise

    except Exception as error:

        print("Document processing error:", error)

        raise HTTPException(
            status_code=500,
            detail="Document processing failed. Please try again."
        )

    finally:

        if temporary_path and os.path.exists(temporary_path):

            try:
                os.remove(temporary_path)

            except Exception as error:
                print("Temporary file cleanup error:", error)

        if gemini_file:

            try:
                gemini_client.files.delete(
                    name=gemini_file.name
                )

            except Exception as error:
                print("Gemini file cleanup error:", error)

# --------------------------------------------------
# 16. SARVAM AI TEXT-TO-SPEECH
# --------------------------------------------------

@app.post("/speak")
def speak(request: TTSRequest):

    text = request.text.strip()

    if not text:
        raise HTTPException(
            status_code=400,
            detail="Text cannot be empty."
        )

    language = request.language

    speaker_map = {
        "ta-IN": "gokul",
        "en-IN": "simran",
        "hi-IN": "simran",
    }

    if language not in speaker_map:
        raise HTTPException(
            status_code=400,
            detail="Unsupported speech language."
        )

    speaker = speaker_map[language]

    try:

        print(
            f"Generating {language} speech using Sarvam AI..."
        )

        response = sarvam_client.text_to_speech.convert(
            text=text,
            language_code=language,
            model="bulbul:v3",
            speaker=speaker,
            output_audio_codec="wav",
        )

        audio_base64 = response.audios[0]

        audio_bytes = base64.b64decode(audio_base64)

        return Response(
            content=audio_bytes,
            media_type="audio/wav"
        )

    except Exception as error:

        print("Sarvam speech error:", error)

        raise HTTPException(
            status_code=500,
            detail="Unable to generate speech."
        )
