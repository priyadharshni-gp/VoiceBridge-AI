import { useState, useEffect, useRef } from "react";
import "./App.css";
import Sidebar from "./Sidebar";

const CONVERSATION_STORAGE_KEY = "voicebridge_saved_conversations_v1";
const EMAIL_STORAGE_KEY = "voicebridge_saved_email_conversations_v1";

// Clean formatting characters returned by the AI before displaying,
// saving, copying, or speaking the response.
function cleanAIText(value) {
  if (typeof value !== "string") return "";

  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, decimal) =>
      String.fromCodePoint(parseInt(decimal, 10))
    )
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\([\\`*_{}[\]()#+.!>|~-])/g, "$1")
    .replace(/\*{1,3}/g, "")
    .replace(/^\s*[-_]{3,}\s*$/gm, "")
    .replace(/^\s*\*{3,}\s*$/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanConversationMessages(messages) {
  if (!Array.isArray(messages)) return [];

  return messages.map((message) => ({
    ...message,
    content:
      message && typeof message.content === "string"
        ? cleanAIText(message.content)
        : message?.content,
  }));
}

function readSavedConversations() {
  try {
    const saved = localStorage.getItem(CONVERSATION_STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : [];

    return Array.isArray(parsed)
      ? parsed.map((conversation) => ({
          ...conversation,
          messages: cleanConversationMessages(conversation.messages),
        }))
      : [];
  } catch (error) {
    console.error("Could not read saved conversations:", error);
    return [];
  }
}

function readSavedEmailConversations() {
  try {
    const saved = localStorage.getItem(EMAIL_STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : [];

    return Array.isArray(parsed)
      ? parsed.map((conversation) => ({
          ...conversation,
          messages: cleanConversationMessages(conversation.messages),
          draft:
            typeof conversation.draft === "string"
              ? cleanAIText(conversation.draft)
              : conversation.draft,
        }))
      : [];
  } catch (error) {
    console.error("Could not read saved email conversations:", error);
    return [];
  }
}

function App() {
  const [language, setLanguage] = useState("en-IN");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [backendMessage, setBackendMessage] = useState("Connecting...");
  const [isSpeaking, setIsSpeaking] = useState(false);

  // General conversation history
  const [savedConversations, setSavedConversations] = useState(
    () => readSavedConversations()
  );

  const [activeConversationId, setActiveConversationId] = useState(
    () => readSavedConversations()[0]?.id || null
  );

  const [conversationHistory, setConversationHistory] = useState(
    () => readSavedConversations()[0]?.messages || []
  );

  const conversationHistoryRef = useRef(
    readSavedConversations()[0]?.messages || []
  );

  // Document states
  const [selectedFile, setSelectedFile] = useState(null);
  const [documentQuestion, setDocumentQuestion] = useState("");
  const [documentAnswer, setDocumentAnswer] = useState("");
  const [documentHistory, setDocumentHistory] = useState([]);
  const [activeDocumentConversationId, setActiveDocumentConversationId] = useState(null);
  const [isDocumentSending, setIsDocumentSending] = useState(false);
  const [documentError, setDocumentError] = useState("");

  // Complaint states
  const [showComplaintSection, setShowComplaintSection] = useState(false);
  const [complaintText, setComplaintText] = useState("");
  const [complaintReply, setComplaintReply] = useState("");
  const [complaintHistory, setComplaintHistory] = useState([]);
  const [activeComplaintConversationId, setActiveComplaintConversationId] = useState(null);
  const [isComplaintSending, setIsComplaintSending] = useState(false);
  const [isComplaintListening, setIsComplaintListening] = useState(false);
  const [complaintError, setComplaintError] = useState("");

  // Complaint draft editing
  const [isComplaintEditing, setIsComplaintEditing] = useState(false);
  const [originalComplaintReply, setOriginalComplaintReply] = useState("");

  // Email states
  const [showEmailSection, setShowEmailSection] = useState(false);
  const [emailText, setEmailText] = useState("");
  const [emailReply, setEmailReply] = useState("");
  const [emailHistory, setEmailHistory] = useState([]);
  const [isEmailSending, setIsEmailSending] = useState(false);
  const [isEmailListening, setIsEmailListening] = useState(false);
  const [emailError, setEmailError] = useState("");

  // Email draft editing
  const [isEmailEditing, setIsEmailEditing] = useState(false);
  const [originalEmailReply, setOriginalEmailReply] = useState("");

  // Persistent email conversation history
  const [savedEmailConversations, setSavedEmailConversations] = useState(
    () => readSavedEmailConversations()
  );

  const [activeEmailConversationId, setActiveEmailConversationId] =
    useState(() => readSavedEmailConversations()[0]?.id || null);

  // Microphone and audio references
  const recognitionRef = useRef(null);
  const audioRef = useRef(null);
  const fileInputRef = useRef(null);
  const complaintRecognitionRef = useRef(null);
  const emailRecognitionRef = useRef(null);

  const shouldListenRef = useRef(false);
  const finishRequestedRef = useRef(false);
  const finalTranscriptRef = useRef("");
  const interimTranscriptRef = useRef("");
  const restartTimerRef = useRef(null);

  const languageCodes = {
    English: "en-IN",
    Tamil: "ta-IN",
    Hindi: "hi-IN",
  };

  // Connect to backend and clean up microphones
  useEffect(() => {
    fetch("http://127.0.0.1:8000/")
      .then((response) => response.json())
      .then((data) => setBackendMessage(data.message))
      .catch(() => setBackendMessage("Backend connection failed"));

    return () => {
      shouldListenRef.current = false;

      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
      }

      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      }

      if (complaintRecognitionRef.current) {
        complaintRecognitionRef.current.stop();
      }

      if (emailRecognitionRef.current) {
        emailRecognitionRef.current.stop();
      }

      window.speechSynthesis.cancel();

      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  // Stop currently playing speech
  const stopSpeech = () => {
    window.speechSynthesis.cancel();

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }

    setIsSpeaking(false);
  };

  // Generate and play AI speech
  const speakResponse = async (text) => {
    text = cleanAIText(text);
    if (!text) return;

    stopSpeech();

    try {
      if (language === "ta-IN") {
        const audioResponse = await fetch(
          "http://127.0.0.1:8000/speak",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              text,
              language: "ta-IN",
            }),
          }
        );

        if (!audioResponse.ok) {
          throw new Error("Tamil audio generation failed");
        }

        const audioBlob = await audioResponse.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);

        audioRef.current = audio;

        audio.onended = () => {
          URL.revokeObjectURL(audioUrl);
          audioRef.current = null;
          setIsSpeaking(false);
        };

        audio.onerror = () => {
          URL.revokeObjectURL(audioUrl);
          audioRef.current = null;
          setIsSpeaking(false);
          setError("Unable to play Tamil audio.");
        };

        setIsSpeaking(true);
        await audio.play();
      } else {
        const speech = new SpeechSynthesisUtterance(text);

        speech.lang = language;
        speech.rate = 1;
        speech.pitch = 1;
        speech.volume = 1;

        speech.onstart = () => setIsSpeaking(true);
        speech.onend = () => setIsSpeaking(false);

        speech.onerror = () => {
          setIsSpeaking(false);
          setError("Unable to play voice response.");
        };

        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(speech);
      }
    } catch (err) {
      setIsSpeaking(false);
      setError(err.message || "Unable to generate speech.");
    }
  };

  // Save general conversation
  const saveGeneralConversation = (updatedHistory, message) => {
    const conversationId =
      activeConversationId || `conversation-${Date.now()}`;

    setActiveConversationId(conversationId);

    setSavedConversations((previousConversations) => {
      const existingConversation = previousConversations.find(
        (conversation) => conversation.id === conversationId
      );

      const updatedConversation = {
        id: conversationId,
        title:
          existingConversation?.title ||
          message.trim().slice(0, 45) ||
          "New conversation",
        messages: updatedHistory,
        updatedAt: new Date().toISOString(),
      };

      const remainingConversations = previousConversations.filter(
        (conversation) => conversation.id !== conversationId
      );

      const allConversations = [
        updatedConversation,
        ...remainingConversations,
      ].slice(0, 50);

      try {
        localStorage.setItem(
          CONVERSATION_STORAGE_KEY,          JSON.stringify(allConversations)
        );
      } catch (storageError) {
        console.error("Could not save conversation:", storageError);
        setError("Conversation could not be saved in this browser.");
      }

      return allConversations;
    });
  };

  // Save document, complaint, and email work in the shared conversation history.
  const saveWorkspaceConversation = (type, updatedHistory, details = {}) => {
    const conversationId = details.id || details.activeId || `${type}-${Date.now()}`;
    const firstUserMessage = updatedHistory.find((message) => message.role === "user");
    const title = details.title || firstUserMessage?.content?.trim().slice(0, 45) || `New ${type} conversation`;
    const entry = {
      id: conversationId,
      type,
      title,
      messages: updatedHistory,
      draft: details.draft || "",
      fileName: details.fileName || "",
      updatedAt: new Date().toISOString(),
    };

    setSavedConversations((previous) => {
      const next = [entry, ...previous.filter((item) => item.id !== conversationId)].slice(0, 50);
      try {
        localStorage.setItem(CONVERSATION_STORAGE_KEY, JSON.stringify(next));
      } catch (storageError) {
        console.error(`Could not save ${type} conversation:`, storageError);
      }
      return next;
    });
    return conversationId;
  };

  // Send message with previous conversation history
  const sendMessage = async (message) => {
    if (!message.trim()) {
      setError("No speech was detected. Please try again.");
      return;
    }

    stopSpeech();
    setIsSending(true);
    setReply("");
    setError("");

    try {
      const previousHistory = conversationHistoryRef.current;

      const response = await fetch("http://127.0.0.1:8000/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message,
          language,
          history: previousHistory,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to get a response from backend"
        );
      }

      const cleanedReply = cleanAIText(data.reply);
      const updatedHistory = [
        ...previousHistory,
        { role: "user", content: message },
        { role: "assistant", content: cleanedReply },
      ].slice(-20);

      conversationHistoryRef.current = updatedHistory;
      setConversationHistory(updatedHistory);
      saveGeneralConversation(updatedHistory, message);

      setReply(cleanedReply);
      await speakResponse(cleanedReply);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setIsSending(false);
    }
  };

  // Start or restart general speech recognition
  const startRecognitionSession = () => {
    if (!shouldListenRef.current) return;

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      shouldListenRef.current = false;
      setIsListening(false);
      setError("Speech recognition is not supported in this browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;

    recognition.lang = language;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);

    recognition.onresult = (event) => {
      let currentInterim = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const spokenText = result[0].transcript;

        if (result.isFinal) {
          finalTranscriptRef.current += spokenText + " ";
        } else {
          currentInterim += spokenText;
        }
      }

      interimTranscriptRef.current = currentInterim;

      setTranscript(
        (finalTranscriptRef.current + " " + currentInterim).trim()
      );
    };

    recognition.onerror = (event) => {
      console.log("Speech recognition event:", event.error);

      if (
        event.error === "no-speech" ||
        event.error === "aborted"
      ) {
        return;
      }

      shouldListenRef.current = false;
      finishRequestedRef.current = false;
      setIsListening(false);
      setError("Voice recognition error: " + event.error);
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }

      interimTranscriptRef.current = "";
      setTranscript(finalTranscriptRef.current.trim());

      if (shouldListenRef.current) {
        restartTimerRef.current = setTimeout(() => {
          if (shouldListenRef.current) {
            startRecognitionSession();
          }
        }, 350);

        return;
      }

      setIsListening(false);

      if (finishRequestedRef.current) {
        finishRequestedRef.current = false;
        sendMessage(finalTranscriptRef.current.trim());
      }
    };

    try {
      recognition.start();
    } catch (err) {
      console.log("Microphone restart error:", err);
      shouldListenRef.current = false;
      finishRequestedRef.current = false;
      setIsListening(false);
      setError("Could not start microphone. Please try again.");
    }
  };

  const startListening = () => {
    setError("");
    setReply("");
    setTranscript("");

    finalTranscriptRef.current = "";
    interimTranscriptRef.current = "";

    shouldListenRef.current = true;
    finishRequestedRef.current = false;

    stopSpeech();
    startRecognitionSession();
  };

  const finishListening = () => {
    if (!shouldListenRef.current) return;

    shouldListenRef.current = false;
    finishRequestedRef.current = true;

    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    if (recognitionRef.current) {
      recognitionRef.current.stop();
    } else {
      finishRequestedRef.current = false;
      sendMessage(finalTranscriptRef.current.trim());
      setIsListening(false);
    }
  };

  const cancelListening = () => {
    shouldListenRef.current = false;
    finishRequestedRef.current = false;

    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }

    finalTranscriptRef.current = "";
    interimTranscriptRef.current = "";

    setTranscript("");
    setIsListening(false);
    setError("");
  };

  const startNewConversation = () => {
    stopSpeech();

    conversationHistoryRef.current = [];
    setConversationHistory([]);
    setActiveConversationId(null);
    setTranscript("");
    setReply("");
    setError("");

    finalTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    setIsListening(false);

    document.getElementById("home-section")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const openSavedConversation = (conversation) => {
    stopSpeech();
    const messages = cleanConversationMessages(conversation.messages);
    const type = conversation.type || "chat";

    setTranscript("");
    setReply("");
    setError("");

    if (type === "email") {
      setShowEmailSection(true);
      setShowComplaintSection(false);
      setEmailHistory(messages);
      setEmailReply(cleanAIText(conversation.draft || [...messages].reverse().find((m) => m.role === "assistant")?.content || ""));
      setActiveEmailConversationId(conversation.id);
      setEmailText("");
      setEmailError("");
      setTimeout(() => document.getElementById("email-section")?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
      return;
    }

    if (type === "complaint") {
      setShowComplaintSection(true);
      setShowEmailSection(false);
      setComplaintHistory(messages);
      setComplaintReply(cleanAIText(conversation.draft || [...messages].reverse().find((m) => m.role === "assistant")?.content || ""));
      setActiveComplaintConversationId(conversation.id);
      setComplaintText("");
      setComplaintError("");
      setTimeout(() => document.getElementById("complaint-section")?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
      return;
    }

    if (type === "document") {
      setDocumentHistory(messages);
      setDocumentQuestion("");
      setDocumentAnswer(cleanAIText(conversation.draft || [...messages].reverse().find((m) => m.role === "assistant")?.content || ""));
      setActiveDocumentConversationId(conversation.id);
      setDocumentError(conversation.fileName ? `Saved document: ${conversation.fileName}. Upload it again to ask more questions.` : "");
      setTimeout(() => document.getElementById("document-section")?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
      return;
    }

    conversationHistoryRef.current = messages;
    setConversationHistory(messages);
    setActiveConversationId(conversation.id);
    document.getElementById("conversation-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const deleteSavedConversation = (conversationId) => {
    const remainingConversations = savedConversations.filter(
      (conversation) => conversation.id !== conversationId
    );

    setSavedConversations(remainingConversations);

    try {
      localStorage.setItem(
        CONVERSATION_STORAGE_KEY,
        JSON.stringify(remainingConversations)
      );
    } catch (storageError) {      console.error("Could not update saved conversations:", storageError);
      setError("Could not update saved conversations.");
    }

    if (activeConversationId === conversationId) {
      conversationHistoryRef.current = [];
      setConversationHistory([]);
      setActiveConversationId(null);
      setReply("");
    }
    if (activeComplaintConversationId === conversationId) {
      setComplaintHistory([]); setComplaintReply(""); setActiveComplaintConversationId(null);
    }
    if (activeDocumentConversationId === conversationId) {
      setDocumentHistory([]); setDocumentAnswer(""); setActiveDocumentConversationId(null);
    }
    const remainingEmailConversations = savedEmailConversations.filter((item) => item.id !== conversationId);
    if (remainingEmailConversations.length !== savedEmailConversations.length) {
      setSavedEmailConversations(remainingEmailConversations);
      try { localStorage.setItem(EMAIL_STORAGE_KEY, JSON.stringify(remainingEmailConversations)); }
      catch (storageError) { console.error("Could not delete email conversation:", storageError); }
    }
    if (activeEmailConversationId === conversationId) {
      setEmailHistory([]); setEmailReply(""); setActiveEmailConversationId(null);
    }
  };

  // Select document
  const handleFileChange = (event) => {
    const file = event.target.files[0];

    setDocumentError("");
    setDocumentAnswer("");

    if (!file) return;

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
    ];

    if (!allowedTypes.includes(file.type)) {
      setDocumentError("Please select a PDF, JPG or PNG file.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setDocumentError("File size must not exceed 10 MB.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  // Upload document and get AI explanation
  const understandDocument = async () => {
    if (!selectedFile) {
      setDocumentError("Please select a document first.");
      return;
    }

    stopSpeech();
    setIsDocumentSending(true);
    setDocumentError("");
    setDocumentAnswer("");

    try {
      const formData = new FormData();

      formData.append("file", selectedFile);
      formData.append(
        "question",
        documentQuestion.trim() ||
          "Please explain this document in simple language."
      );
      formData.append("language", language);

      const response = await fetch(
        "http://127.0.0.1:8000/document",
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to understand the document."
        );
      }

      const cleanedAnswer = cleanAIText(data.answer);
      const question = documentQuestion.trim() || "Please explain this document in simple language.";
      const updatedHistory = [...documentHistory, { role: "user", content: `${selectedFile.name}: ${question}` }, { role: "assistant", content: cleanedAnswer }].slice(-40);
      setDocumentHistory(updatedHistory);
      setDocumentAnswer(cleanedAnswer);
      const savedId = saveWorkspaceConversation("document", updatedHistory, { activeId: activeDocumentConversationId, draft: cleanedAnswer, fileName: selectedFile.name });
      setActiveDocumentConversationId(savedId);
      await speakResponse(cleanedAnswer);
    } catch (err) {
      setDocumentError(
        err.message || "Document processing failed."
      );
    } finally {
      setIsDocumentSending(false);
    }
  };

  const removeDocument = () => {
    setSelectedFile(null);
    setDocumentAnswer("");
    setDocumentQuestion("");
    setDocumentError("");
    setDocumentHistory([]);
    setActiveDocumentConversationId(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Open document section
  const openDocumentSection = () => {
    document.getElementById("document-section")?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });

    setTimeout(() => {
      fileInputRef.current?.click();
    }, 300);
  };

  // Open complaint workspace
  const openComplaintSection = () => {
    setShowComplaintSection(true);
    setShowEmailSection(false);
    setComplaintError("");

    setTimeout(() => {
      document.getElementById("complaint-section")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 0);
  };

  // Complaint voice input
  const startComplaintVoiceInput = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setComplaintError(
        "Speech recognition is not supported in this browser. Please type your details instead."
      );
      return;
    }

    if (complaintRecognitionRef.current) {
      complaintRecognitionRef.current.stop();
      complaintRecognitionRef.current = null;
    }

    setComplaintError("");

    const recognition = new SpeechRecognition();
    complaintRecognitionRef.current = recognition;

    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsComplaintListening(true);

    recognition.onresult = (event) => {
      const spokenText = event.results[0][0].transcript.trim();

      if (spokenText) {
        setComplaintText((previous) =>
          previous.trim()
            ? `${previous.trim()} ${spokenText}`
            : spokenText
        );
      }
    };

    recognition.onerror = (event) => {
      if (
        event.error !== "no-speech" &&
        event.error !== "aborted"
      ) {
        setComplaintError(
          "Voice recognition error: " + event.error
        );
      }

      setIsComplaintListening(false);
    };

    recognition.onend = () => {
      setIsComplaintListening(false);

      if (complaintRecognitionRef.current === recognition) {
        complaintRecognitionRef.current = null;
      }
    };

    try {
      recognition.start();
    } catch {
      setIsComplaintListening(false);
      setComplaintError(
        "Could not start the microphone. Please try again."
      );
    }
  };

  // Send complaint conversation to backend
  const createComplaint = async () => {
    if (!complaintText.trim()) {
      setComplaintError(
        "Please describe your problem or answer the AI's previous question."
      );
      return;
    }

    stopSpeech();
    setIsComplaintSending(true);
    setComplaintError("");
    setComplaintReply("");
    setIsComplaintEditing(false);
    setOriginalComplaintReply("");

    try {
      const response = await fetch(
        "http://127.0.0.1:8000/complaint",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: complaintText.trim(),
            language,
            history: complaintHistory,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to prepare your complaint letter."
        );
      }

      const cleanedReply = cleanAIText(data.reply);
      const updatedHistory = [
        ...complaintHistory,
        { role: "user", content: complaintText.trim() },
        { role: "assistant", content: cleanedReply },
      ];

      setComplaintHistory(updatedHistory);
      setComplaintReply(cleanedReply);
      setComplaintText("");
      const savedId = saveWorkspaceConversation("complaint", updatedHistory, { activeId: activeComplaintConversationId, draft: cleanedReply });
      setActiveComplaintConversationId(savedId);

      await speakResponse(cleanedReply);
    } catch (err) {
      setComplaintError(err.message || "Something went wrong.");
    } finally {
      setIsComplaintSending(false);
    }
  };

  // Start editing complaint draft
  const editComplaint = () => {
    setOriginalComplaintReply(complaintReply);
    setIsComplaintEditing(true);
    setComplaintError("");
  };

  // Save edited complaint draft
  const saveComplaintEdit = () => {
    if (!complaintReply.trim()) {
      setComplaintError("The complaint draft cannot be empty.");
      return;
    }

    const updatedHistory = [...complaintHistory];
    const lastAssistantIndex = updatedHistory.map((message) => message.role).lastIndexOf("assistant");
    if (lastAssistantIndex >= 0) updatedHistory[lastAssistantIndex] = { ...updatedHistory[lastAssistantIndex], content: cleanAIText(complaintReply) };
    setComplaintHistory(updatedHistory);
    const savedId = saveWorkspaceConversation("complaint", updatedHistory, { activeId: activeComplaintConversationId, draft: cleanAIText(complaintReply) });
    setActiveComplaintConversationId(savedId);
    setIsComplaintEditing(false);
    setOriginalComplaintReply("");
    setComplaintError("Complaint draft updated successfully.");
  };

  // Cancel complaint editing and restore original draft
  const cancelComplaintEdit = () => {
    setComplaintReply(originalComplaintReply);
    setOriginalComplaintReply("");
    setIsComplaintEditing(false);
    setComplaintError("");
  };

  const copyComplaint = async () => {
    if (!complaintReply) return;

    try {
      await navigator.clipboard.writeText(cleanAIText(complaintReply));
      setComplaintError("Complaint text copied successfully.");
    } catch {
      setComplaintError(
        "Could not copy automatically. Please select and copy the text."
      );    }
  };

  const resetComplaint = () => {
    if (complaintRecognitionRef.current) {
      complaintRecognitionRef.current.stop();
      complaintRecognitionRef.current = null;
    }

    setComplaintText("");
    setComplaintReply("");
    setComplaintHistory([]);
    setActiveComplaintConversationId(null);
    setComplaintError("");
    setIsComplaintListening(false);
    setIsComplaintEditing(false);
    setOriginalComplaintReply("");
  };

  // Open email workspace
  const openEmailSection = () => {
    setShowEmailSection(true);
    setShowComplaintSection(false);
    setEmailError("");

    setTimeout(() => {
      document.getElementById("email-section")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 0);
  };

  // Save email conversation in browser storage
  const saveEmailConversation = (
    updatedHistory,
    latestMessage,
    latestDraft
  ) => {
    const conversationId =
      activeEmailConversationId || `email-${Date.now()}`;

    setActiveEmailConversationId(conversationId);

    setSavedEmailConversations((previousConversations) => {
      const existingConversation = previousConversations.find(
        (conversation) => conversation.id === conversationId
      );

      const firstUserMessage = updatedHistory.find(
        (message) => message.role === "user"
      );

      const updatedConversation = {
        id: conversationId,
        title:
          existingConversation?.title ||
          firstUserMessage?.content?.trim().slice(0, 45) ||
          latestMessage?.trim().slice(0, 45) ||
          "New email conversation",
        messages: updatedHistory,
        draft: latestDraft,
        updatedAt: new Date().toISOString(),
      };

      const remainingConversations = previousConversations.filter(
        (conversation) => conversation.id !== conversationId
      );

      const allConversations = [
        updatedConversation,
        ...remainingConversations,
      ].slice(0, 50);

      try {
        localStorage.setItem(
          EMAIL_STORAGE_KEY,
          JSON.stringify(allConversations)
        );
      } catch (storageError) {
        console.error(
          "Could not save email conversation:",
          storageError
        );
        setEmailError(
          "Email conversation could not be saved in this browser."
        );
      }

      return allConversations;
    });

    saveWorkspaceConversation("email", updatedHistory, { id: conversationId, draft: latestDraft });
  };

  // Open a previously saved email conversation
  const openSavedEmailConversation = (conversation) => {
    stopSpeech();

    const messages = cleanConversationMessages(conversation.messages);

    setEmailHistory(messages);
    setEmailReply(
      (conversation.draft ? cleanAIText(conversation.draft) : "") ||
        [...messages]
          .reverse()
          .find((message) => message.role === "assistant")?.content ||
        ""
    );
    setActiveEmailConversationId(conversation.id);
    setEmailText("");
    setEmailError("");
    setIsEmailEditing(false);
    setOriginalEmailReply("");

    setTimeout(() => {
      document.getElementById("email-section")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 0);
  };

  // Delete a saved email conversation
  const deleteSavedEmailConversation = (conversationId) => {
    const remainingConversations = savedEmailConversations.filter(
      (conversation) => conversation.id !== conversationId
    );

    setSavedEmailConversations(remainingConversations);

    try {
      localStorage.setItem(
        EMAIL_STORAGE_KEY,
        JSON.stringify(remainingConversations)
      );
    } catch (storageError) {
      console.error(
        "Could not update saved email conversations:",
        storageError
      );
      setEmailError("Could not update saved email conversations.");
    }

    if (activeEmailConversationId === conversationId) {
      setEmailHistory([]);
      setEmailReply("");
      setEmailText("");
      setActiveEmailConversationId(null);
      setIsEmailEditing(false);
      setOriginalEmailReply("");
    }
  };

  // Email voice input
  const startEmailVoiceInput = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setEmailError(
        "Speech recognition is not supported in this browser. Please type your email instructions instead."
      );
      return;
    }

    if (emailRecognitionRef.current) {
      emailRecognitionRef.current.stop();
      emailRecognitionRef.current = null;
    }

    setEmailError("");

    const recognition = new SpeechRecognition();
    emailRecognitionRef.current = recognition;

    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsEmailListening(true);

    recognition.onresult = (event) => {
      const spokenText = event.results[0][0].transcript.trim();

      if (spokenText) {
        setEmailText((previous) =>
          previous.trim()
            ? `${previous.trim()} ${spokenText}`
            : spokenText
        );
      }
    };

    recognition.onerror = (event) => {
      if (
        event.error !== "no-speech" &&
        event.error !== "aborted"
      ) {
        setEmailError("Voice recognition error: " + event.error);
      }

      setIsEmailListening(false);
    };

    recognition.onend = () => {
      setIsEmailListening(false);

      if (emailRecognitionRef.current === recognition) {
        emailRecognitionRef.current = null;
      }
    };

    try {
      recognition.start();
    } catch {
      setIsEmailListening(false);
      setEmailError(
        "Could not start the microphone. Please try again."
      );
    }
  };

  // Send email instructions and conversation history to backend
  const createEmail = async () => {
    if (!emailText.trim()) {
      setEmailError(
        "Please describe the email you want to write or answer the AI's question."
      );
      return;
    }

    stopSpeech();
    setIsEmailSending(true);
    setEmailError("");
    setEmailReply("");
    setIsEmailEditing(false);
    setOriginalEmailReply("");

    try {
      const response = await fetch(
        "http://127.0.0.1:8000/email",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: emailText.trim(),
            language,
            history: emailHistory,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to prepare your email."
        );
      }

      const cleanedReply = cleanAIText(data.reply);
      const updatedHistory = [
        ...emailHistory,
        { role: "user", content: emailText.trim() },
        { role: "assistant", content: cleanedReply },
      ];

      setEmailHistory(updatedHistory);
      setEmailReply(cleanedReply);
      setEmailText("");

      saveEmailConversation(
        updatedHistory,
        emailText.trim(),
        cleanedReply
      );

      await speakResponse(cleanedReply);
    } catch (err) {
      setEmailError(err.message || "Something went wrong.");
    } finally {
      setIsEmailSending(false);
    }
  };

  // Start editing email draft
  const editEmail = () => {
    setOriginalEmailReply(emailReply);
    setIsEmailEditing(true);
    setEmailError("");
  };

  // Save edited email draft and update saved conversation
  const saveEmailEdit = () => {
    if (!emailReply.trim()) {
      setEmailError("The email draft cannot be empty.");
      return;
    }

    const updatedHistory = [...emailHistory];
    const lastAssistantIndex = updatedHistory
      .map((message) => message.role)
      .lastIndexOf("assistant");

    if (lastAssistantIndex >= 0) {
      updatedHistory[lastAssistantIndex] = {
        ...updatedHistory[lastAssistantIndex],
        content: cleanAIText(emailReply),
      };
    }

    setEmailHistory(updatedHistory);

    saveEmailConversation(
      updatedHistory,
      updatedHistory.find((message) => message.role === "user")?.content || "",
      cleanAIText(emailReply)
    );

    setIsEmailEditing(false);
    setOriginalEmailReply("");
    setEmailError("Email draft updated successfully.");
  };

  // Cancel email editing and restore original draft
  const cancelEmailEdit = () => {    setEmailReply(originalEmailReply);
    setOriginalEmailReply("");
    setIsEmailEditing(false);
    setEmailError("");
  };

  // Copy generated email
  const copyEmail = async () => {
    if (!emailReply) return;

    try {
      await navigator.clipboard.writeText(cleanAIText(emailReply));
      setEmailError("Email copied successfully.");
    } catch {
      setEmailError(
        "Could not copy automatically. Please select and copy the email."
      );
    }
  };

  // Start a new email conversation
  const resetEmail = () => {
    if (emailRecognitionRef.current) {
      emailRecognitionRef.current.stop();
      emailRecognitionRef.current = null;
    }

    setEmailText("");
    setEmailReply("");
    setEmailHistory([]);
    setEmailError("");
    setIsEmailListening(false);
    setIsEmailEditing(false);
    setOriginalEmailReply("");
    setActiveEmailConversationId(null);
  };

  const unifiedConversationMap = new Map();
  savedEmailConversations.forEach((conversation) => {
    unifiedConversationMap.set(conversation.id, { ...conversation, type: "email" });
  });
  savedConversations.forEach((conversation) => {
    unifiedConversationMap.set(conversation.id, { ...conversation, type: conversation.type || "chat" });
  });
  const unifiedSavedConversations = [...unifiedConversationMap.values()]
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="logo">
          <span>🎙️</span>
          <h2>VoiceBridge AI</h2>
        </div>

        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          disabled={
            isListening ||
            isSending ||
            isDocumentSending ||
            isComplaintSending ||
            isComplaintListening ||
            isEmailSending ||
            isEmailListening
          }
        >
          {Object.entries(languageCodes).map(([name, code]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </header>

      {/* Sidebar navigation */}
      <Sidebar
        onNewConversation={startNewConversation}
        onOpenComplaint={openComplaintSection}
        onOpenEmail={openEmailSection}
      />

      <main className="main-content">
        {/* Welcome section */}
        <section className="welcome" id="home-section">
          <p className="greeting">YOUR EVERYDAY VOICE ASSISTANT</p>

          <h1>Speak naturally. Get things done.</h1>

          <p className="description">
            Your voice is all you need. Talk to VoiceBridge AI
            and make everyday digital tasks easier.
          </p>

          <p className="language-info">
            Backend: {backendMessage}
          </p>
        </section>

        {/* Main voice assistant */}
        <section className="voice-section">
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "15px",
              flexWrap: "wrap",
            }}
          >
            <h2>How can I help you today?</h2>

            <button
              type="button"
              onClick={startNewConversation}
              disabled={isListening || isSending || isDocumentSending}
              style={{
                padding: "9px 16px",
                border: "1px solid #414D59",
                borderRadius: "20px",
                background: "#303943",
                color: "#F1F5F9",
                fontWeight: "600",
                cursor: "pointer",
              }}
            >
              + New Conversation
            </button>
          </div>

          <p style={{ fontSize: "13px", color: "#A8B3BF" }}>
            {conversationHistory.length > 0
              ? `Conversation memory active · ${conversationHistory.length / 2} exchanges`
              : "Start speaking. I'll remember the details you share in this conversation."}
          </p>

          <div className="mic-circle">
            <button
              className="mic-button"
              onClick={startListening}
              disabled={isListening || isSending || isDocumentSending}
              aria-label="Start voice recognition"
            >
              🎤
            </button>
          </div>

          <p>
            {isListening
              ? "Listening... Speak naturally and pause whenever you need."
              : isSending
              ? "Sending your complete message..."
              : isSpeaking
              ? "Speaking..."
              : "Tap the microphone and start speaking"}
          </p>

          {isListening && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: "12px",
                flexWrap: "wrap",
                margin: "15px 0",
              }}
            >
              <button
                type="button"
                onClick={finishListening}
                style={{
                  padding: "12px 22px",
                  border: "none",
                  borderRadius: "25px",
                  background: "#14B8A6",
                  color: "#102326",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                ✓ Finish & Send
              </button>

              <button
                type="button"
                onClick={cancelListening}
                style={{
                  padding: "12px 22px",
                  border: "1px solid #414D59",
                  borderRadius: "25px",
                  background: "#303943",
                  color: "#F1F5F9",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                ✕ Cancel
              </button>
            </div>
          )}

          {isListening && (
            <p style={{ fontSize: "13px", color: "#A8B3BF" }}>
              Take your time. VoiceBridge will wait until you
              press Finish & Send.
            </p>
          )}

          {transcript && (
            <div className="transcript-box">
              <h3>You said:</h3>
              <p>{transcript}</p>
            </div>
          )}

          {isSending && <p>Getting your response...</p>}

          {reply && (
            <div className="transcript-box">
              <h3>VoiceBridge AI:</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{reply}</p>
            </div>
          )}

          {isSpeaking && (
            <button className="mic-button" onClick={stopSpeech}>
              🔇 Stop speaking
            </button>
          )}

          {error && <p className="error-message">{error}</p>}
        </section>

        {/* Document understanding */}
        <section
          id="document-section"
          className="document-section"
          style={{
            maxWidth: "750px",
            margin: "40px auto",
            padding: "25px",
            borderRadius: "16px",
            background: "#252D36",
            boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
          }}
        >
          <h2>📄 Understand a Document</h2>

          <p>
            Upload a bill, notice or document.
            VoiceBridge AI will explain it in your language.
          </p>

          <div
            style={{
              marginTop: "20px",
              padding: "25px",
              border: "2px dashed #536170",
              borderRadius: "12px",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: "40px" }}>📁</div>

            <h3>Select your document</h3>

            <p style={{ color: "#A8B3BF" }}>
              Supported formats: PDF, JPG, PNG
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={handleFileChange}
              disabled={isDocumentSending}
              style={{ marginTop: "12px", maxWidth: "100%" }}
            />

            {selectedFile && (
              <div style={{ marginTop: "15px" }}>
                <p><strong>Selected file:</strong></p>
                <p>{selectedFile.name}</p>

                <button
                  type="button"
                  onClick={removeDocument}
                  disabled={isDocumentSending}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "1px solid #414D59",
                    background: "#303943",
                    color: "#F1F5F9",
                    cursor: "pointer",
                  }}
                >
                  Remove file ✕
                </button>
              </div>
            )}
          </div>

          <div style={{ marginTop: "22px" }}>
            <label
              htmlFor="document-question"
              style={{
                display: "block",
                marginBottom: "10px",
                fontWeight: "600",
              }}
            >
              What would you like to know about this document?
            </label>

            <textarea
              id="document-question"
              value={documentQuestion}
              onChange={(e) => setDocumentQuestion(e.target.value)}
              placeholder="Example: Explain this bill and tell me the last payment date."
              rows={4}
              disabled={isDocumentSending}
              style={{
                width: "100%",
                padding: "12px",
                border: "1px solid #414D59",
                borderRadius: "8px",
                resize: "vertical",                fontFamily: "inherit",
                boxSizing: "border-box",
                background: "#20252B",
                color: "#F1F5F9",
              }}
            />
          </div>

          <button
            onClick={understandDocument}
            disabled={
              !selectedFile ||
              isDocumentSending ||
              isSending ||
              isListening
            }
            style={{
              width: "100%",
              marginTop: "18px",
              padding: "14px",
              border: "none",
              borderRadius: "10px",
              background:
                !selectedFile || isDocumentSending || isSending || isListening
                  ? "#536170"
                  : "#14B8A6",
              color: "#102326",
              fontSize: "16px",
              fontWeight: "600",
              cursor:
                !selectedFile || isDocumentSending || isSending || isListening
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            {isDocumentSending
              ? "Understanding your document..."
              : "Understand Document ✨"}
          </button>

          {documentError && (
            <p className="error-message" style={{ marginTop: "15px" }}>
              {documentError}
            </p>
          )}

          {documentAnswer && (
            <div className="transcript-box" style={{ marginTop: "25px" }}>
              <h3>🤖 VoiceBridge AI Explanation</h3>

              <p style={{ whiteSpace: "pre-wrap" }}>
                {documentAnswer}
              </p>

              <button
                className="mic-button"
                onClick={() => speakResponse(documentAnswer)}
                style={{ marginTop: "12px" }}
              >
                🔊 Listen again
              </button>

              {isSpeaking && (
                <button
                  className="mic-button"
                  onClick={stopSpeech}
                  style={{ marginTop: "12px" }}
                >
                  🔇 Stop speaking
                </button>
              )}
            </div>
          )}
        </section>

        {/* Complaint letter workspace */}
        {showComplaintSection && (
          <section
            id="complaint-section"
            style={{
              maxWidth: "750px",
              margin: "40px auto",
              padding: "25px",
              borderRadius: "16px",
              background: "#252D36",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <h2 style={{ margin: 0 }}>📝 Create a Complaint Letter</h2>

              <button
                type="button"
                onClick={() => setShowComplaintSection(false)}
                style={{
                  border: "1px solid #414D59",
                  borderRadius: "8px",
                  padding: "8px 12px",
                  background: "#303943",
                  color: "#F1F5F9",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>

            <p style={{ color: "#A8B3BF", lineHeight: 1.6 }}>
              Explain your problem in{" "}
              {language === "ta-IN"
                ? "Tamil"
                : language === "hi-IN"
                ? "Hindi"
                : "English"}
              . VoiceBridge AI can ask follow-up questions and prepare
              a complaint letter for you to review.
            </p>

            {complaintHistory.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  margin: "18px 0",
                  maxHeight: "320px",
                  overflowY: "auto",
                }}
              >
                {complaintHistory.map((item, index) => (
                  <div
                    key={`${index}-${item.role}`}
                    style={{
                      alignSelf:
                        item.role === "user" ? "flex-end" : "flex-start",
                      maxWidth: "90%",
                      padding: "12px 16px",
                      borderRadius: "12px",
                      background:
                        item.role === "user" ? "#244A4A" : "#303943",
                      color: "#F1F5F9",
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    <strong>
                      {item.role === "user" ? "You" : "VoiceBridge AI"}
                    </strong>

                    <p style={{ margin: "6px 0 0", lineHeight: 1.5 }}>
                      {item.content}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <label
              htmlFor="complaint-input"
              style={{
                display: "block",
                fontWeight: "600",
                marginBottom: "8px",
              }}
            >
              Describe your problem or answer the AI's question
            </label>

            <textarea
              id="complaint-input"
              value={complaintText}
              onChange={(event) => setComplaintText(event.target.value)}
              placeholder="Example: I paid my electricity bill, but the payment is not updated."
              rows={5}
              disabled={isComplaintSending || isComplaintListening}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "13px",
                border: "1px solid #414D59",
                borderRadius: "10px",
                resize: "vertical",
                fontFamily: "inherit",
                background: "#20252B",
                color: "#F1F5F9",
              }}
            />

            <div
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
                marginTop: "14px",
              }}
            >
              <button
                type="button"
                onClick={startComplaintVoiceInput}
                disabled={isComplaintSending || isComplaintListening}
                style={{
                  flex: "1",
                  minWidth: "150px",
                  padding: "12px",
                  border: "1px solid #414D59",
                  borderRadius: "10px",
                  background: "#303943",
                  color: "#F1F5F9",
                  fontWeight: "600",
                  cursor: "pointer",
                }}
              >
                {isComplaintListening ? "🎙️ Listening..." : "🎤 Speak"}
              </button>

              <button
                type="button"
                onClick={createComplaint}
                disabled={
                  !complaintText.trim() ||
                  isComplaintSending ||
                  isComplaintListening
                }
                style={{
                  flex: "2",
                  minWidth: "180px",
                  padding: "12px",
                  border: "none",
                  borderRadius: "10px",
                  background:
                    !complaintText.trim() ||
                    isComplaintSending ||
                    isComplaintListening
                      ? "#536170"
                      : "#14B8A6",
                  color: "#102326",
                  fontWeight: "600",
                  cursor: "pointer",
                }}
              >
                {isComplaintSending
                  ? "Preparing..."
                  : "Send to VoiceBridge ✨"}
              </button>
            </div>

            {/* Complaint draft */}
            {complaintReply && (
              <div className="draft-box">
                <h3>🤖 VoiceBridge AI Complaint Draft</h3>

                {isComplaintEditing ? (
                  <>
                    <textarea
                      className="draft-editor"
                      value={complaintReply}
                      onChange={(event) =>
                        setComplaintReply(event.target.value)
                      }
                      placeholder="Edit your complaint letter here..."
                    />

                    <div className="draft-actions">
                      <button
                        type="button"
                        onClick={saveComplaintEdit}
                      >
                        ✓ Save changes
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={cancelComplaintEdit}
                      >
                        ✕ Cancel editing
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="draft-content">{complaintReply}</p>

                    <div className="draft-actions">
                      <button type="button" onClick={copyComplaint}>
                        📋 Copy complaint
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => speakResponse(complaintReply)}
                      >
                        🔊 Listen again
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={editComplaint}
                      >
                        ✏️ Edit draft
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {complaintError && (
              <p
                style={{
                  marginTop: "14px",
                  color: complaintError.includes("successfully")
                    ? "#5EE0A0"
                    : "#FCA5A5",
                }}
              >
                {complaintError}
              </p>
            )}            <button
              type="button"
              onClick={resetComplaint}
              disabled={isComplaintSending || isComplaintListening}
              style={{
                marginTop: "16px",
                padding: "9px 14px",
                border: "1px solid #414D59",
                borderRadius: "8px",
                background: "#303943",
                color: "#F1F5F9",
                cursor: "pointer",
              }}
            >
              Start a new complaint
            </button>
          </section>
        )}

        {/* Email draft workspace */}
        {showEmailSection && (
          <section
            id="email-section"
            style={{
              maxWidth: "750px",
              margin: "40px auto",
              padding: "25px",
              borderRadius: "16px",
              background: "#252D36",
              boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <h2 style={{ margin: 0 }}>✉️ Draft a Professional Email</h2>

              <button
                type="button"
                onClick={() => setShowEmailSection(false)}
                style={{
                  border: "1px solid #414D59",
                  borderRadius: "8px",
                  padding: "8px 12px",
                  background: "#303943",
                  color: "#F1F5F9",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>

            <p style={{ color: "#A8B3BF", lineHeight: 1.6 }}>
              Tell VoiceBridge what email you want to write.
              You can type or speak in{" "}
              {language === "ta-IN"
                ? "Tamil"
                : language === "hi-IN"
                ? "Hindi"
                : "English"}
              . It will ask for missing details and prepare a
              professional email for you.
            </p>

            {/* Email conversation */}
            {emailHistory.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  margin: "18px 0",
                  maxHeight: "350px",
                  overflowY: "auto",
                }}
              >
                {emailHistory.map((item, index) => (
                  <div
                    key={`${index}-${item.role}`}
                    style={{
                      alignSelf:
                        item.role === "user" ? "flex-end" : "flex-start",
                      maxWidth: "90%",
                      padding: "12px 16px",
                      borderRadius: "12px",
                      background:
                        item.role === "user" ? "#244A4A" : "#303943",
                      color: "#F1F5F9",
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    <strong>
                      {item.role === "user" ? "You" : "VoiceBridge AI"}
                    </strong>

                    <p style={{ margin: "6px 0 0", lineHeight: 1.5 }}>
                      {item.content}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <label
              htmlFor="email-input"
              style={{
                display: "block",
                fontWeight: "600",
                marginBottom: "8px",
              }}
            >
              Describe the email you want to write or answer the AI's question
            </label>

            <textarea
              id="email-input"
              value={emailText}
              onChange={(event) => setEmailText(event.target.value)}
              placeholder="Example: I want to write an email to my professor asking for two days' leave because I am not feeling well."
              rows={5}
              disabled={isEmailSending || isEmailListening}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "13px",
                border: "1px solid #414D59",
                borderRadius: "10px",
                resize: "vertical",
                fontFamily: "inherit",
                background: "#20252B",
                color: "#F1F5F9",
              }}
            />

            <div
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
                marginTop: "14px",
              }}
            >
              <button
                type="button"
                onClick={startEmailVoiceInput}
                disabled={isEmailSending || isEmailListening}
                style={{
                  flex: "1",
                  minWidth: "150px",
                  padding: "12px",
                  border: "1px solid #414D59",
                  borderRadius: "10px",
                  background: "#303943",
                  color: "#F1F5F9",
                  fontWeight: "600",
                  cursor: "pointer",
                }}
              >
                {isEmailListening ? "🎙️ Listening..." : "🎤 Speak"}
              </button>

              <button
                type="button"
                onClick={createEmail}
                disabled={
                  !emailText.trim() ||
                  isEmailSending ||
                  isEmailListening
                }
                style={{
                  flex: "2",
                  minWidth: "180px",
                  padding: "12px",
                  border: "none",
                  borderRadius: "10px",
                  background:
                    !emailText.trim() ||
                    isEmailSending ||
                    isEmailListening
                      ? "#536170"
                      : "#14B8A6",
                  color: "#102326",
                  fontWeight: "600",
                  cursor: "pointer",
                }}
              >
                {isEmailSending
                  ? "Preparing your email..."
                  : "Send to VoiceBridge ✨"}
              </button>
            </div>

            {/* Generated email draft */}
            {emailReply && (
              <div className="draft-box">
                <h3>🤖 VoiceBridge AI Email Draft</h3>

                {isEmailEditing ? (
                  <>
                    <textarea
                      className="draft-editor"
                      value={emailReply}
                      onChange={(event) =>
                        setEmailReply(event.target.value)
                      }
                      placeholder="Edit your email here..."
                    />

                    <div className="draft-actions">
                      <button type="button" onClick={saveEmailEdit}>
                        ✓ Save changes
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={cancelEmailEdit}
                      >
                        ✕ Cancel editing
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="draft-content">{emailReply}</p>

                    <div className="draft-actions">
                      <button type="button" onClick={copyEmail}>
                        📋 Copy email
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => speakResponse(emailReply)}
                      >
                        🔊 Listen again
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={editEmail}
                      >
                        ✏️ Edit draft
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {emailError && (
              <p
                style={{
                  marginTop: "14px",
                  color: emailError.includes("successfully")
                    ? "#5EE0A0"
                    : "#FCA5A5",
                }}
              >
                {emailError}
              </p>
            )}

            {/* Previous Email Conversations */}
            <div
              style={{
                marginTop: "25px",
                borderTop: "1px solid #414D59",
                paddingTop: "18px",
              }}
            >
              <h3 style={{ margin: "0 0 12px", color: "#F1F5F9" }}>
                🗂️ Previous Email Conversations
              </h3>

              {savedEmailConversations.length === 0 ? (
                <p style={{ color: "#A8B3BF", fontSize: "14px" }}>
                  Your saved email conversations will appear here.
                </p>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  {savedEmailConversations.map((conversation) => (
                    <div
                      key={conversation.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                        padding: "12px",
                        borderRadius: "10px",
                        border:
                          activeEmailConversationId === conversation.id
                            ? "2px solid #14B8A6"
                            : "1px solid #414D59",
                        background:
                          activeEmailConversationId === conversation.id
                            ? "#244A4A"
                            : "#303943",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          openSavedEmailConversation(conversation)
                        }
                        style={{
                          flex: "1",
                          minWidth: "180px",
                          textAlign: "left",
                          border: "none",                          background: "transparent",
                          color: "#F1F5F9",
                          cursor: "pointer",
                          padding: "4px",
                        }}
                      >
                        <strong style={{ display: "block" }}>
                          {conversation.title || "Untitled email"}
                        </strong>

                        <span style={{ fontSize: "12px", color: "#A8B3BF" }}>
                          {Array.isArray(conversation.messages)
                            ? `${conversation.messages.length} messages`
                            : "Saved email conversation"}
                          {conversation.updatedAt
                            ? ` · ${new Date(
                                conversation.updatedAt
                              ).toLocaleString()}`
                            : ""}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          deleteSavedEmailConversation(conversation.id)
                        }
                        aria-label="Delete saved email conversation"
                        style={{
                          border: "1px solid #536170",
                          borderRadius: "8px",
                          padding: "7px 10px",
                          background: "#20252B",
                          color: "#F1F5F9",
                          cursor: "pointer",
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={resetEmail}
              disabled={isEmailSending || isEmailListening}
              style={{
                marginTop: "16px",
                padding: "9px 14px",
                border: "1px solid #414D59",
                borderRadius: "8px",
                background: "#303943",
                color: "#F1F5F9",
                cursor: "pointer",
              }}
            >
              Start a new email
            </button>
          </section>
        )}

        {/* General conversation history */}
        <section
          id="conversation-history"
          className="conversation-history"
          style={{
            maxWidth: "750px",
            margin: "40px auto",
            padding: "25px",
            borderRadius: "16px",
            background: "#252D36",
            boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <h2 style={{ margin: 0 }}>💬 Your Conversation</h2>

            <span style={{ fontSize: "13px", color: "#A8B3BF" }}>
              {conversationHistory.length} current chat messages
            </span>
          </div>

          <p style={{ color: "#A8B3BF", fontSize: "14px", marginTop: "10px" }}>
            Your current conversation is saved automatically in this browser.
            You can return to older conversations whenever you want.
          </p>

          {conversationHistory.length === 0 ? (
            <p
              style={{
                textAlign: "center",
                padding: "25px",
                color: "#A8B3BF",
                background: "#303943",
                borderRadius: "12px",
              }}
            >
              Your conversation will appear here after your first message.
            </p>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "15px",
                maxHeight: "450px",
                overflowY: "auto",
                padding: "10px 4px",
              }}
            >
              {conversationHistory.map((message, index) => (
                <div
                  key={`${index}-${message.role}`}
                  style={{
                    alignSelf:
                      message.role === "user" ? "flex-end" : "flex-start",
                    width: "fit-content",
                    maxWidth: "85%",
                    padding: "14px 18px",
                    borderRadius: "14px",
                    background:
                      message.role === "user" ? "#244A4A" : "#303943",
                    color: "#F1F5F9",
                    overflowWrap: "anywhere",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  <strong>
                    {message.role === "user" ? "You" : "VoiceBridge AI"}
                  </strong>

                  <p style={{ margin: "7px 0 0", lineHeight: 1.5 }}>
                    {message.content}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Previously saved general conversations */}
          <div
            style={{
              marginTop: "25px",
              borderTop: "1px solid #414D59",
              paddingTop: "18px",
            }}
          >
            <h3 style={{ margin: "0 0 12px", color: "#F1F5F9" }}>
              🗂️ Previous Conversations
            </h3>

            {unifiedSavedConversations.length === 0 ? (
              <p style={{ color: "#A8B3BF", fontSize: "14px" }}>
                Your saved conversations will appear here.
              </p>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                {unifiedSavedConversations.map((conversation) => (
                  <div
                    key={conversation.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                      padding: "12px",
                      borderRadius: "10px",
                      border:
                        activeConversationId === conversation.id
                          ? "2px solid #14B8A6"
                          : "1px solid #414D59",
                      background:
                        activeConversationId === conversation.id
                          ? "#244A4A"
                          : "#303943",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => openSavedConversation(conversation)}
                      style={{
                        flex: "1",
                        minWidth: "180px",
                        textAlign: "left",
                        border: "none",
                        background: "transparent",
                        color: "#F1F5F9",
                        cursor: "pointer",
                        padding: "4px",
                      }}
                    >
                      <strong style={{ display: "block" }}>
                        {conversation.type === "document" ? "📄 " : conversation.type === "complaint" ? "📝 " : conversation.type === "email" ? "✉️ " : "💬 "}
                        {conversation.title || "Untitled conversation"}
                      </strong>
                      <span style={{ fontSize: "11px", color: "#14B8A6", display: "block", marginTop: "3px" }}>
                        {conversation.type === "document" ? "DOCUMENT" : conversation.type === "complaint" ? "COMPLAINT" : conversation.type === "email" ? "EMAIL" : "CHAT"}
                        {conversation.fileName ? ` · ${conversation.fileName}` : ""}
                      </span>

                      <span style={{ fontSize: "12px", color: "#A8B3BF" }}>
                        {Array.isArray(conversation.messages)
                          ? `${conversation.messages.length} messages`
                          : "Saved conversation"}
                        {conversation.updatedAt
                          ? ` · ${new Date(
                              conversation.updatedAt
                            ).toLocaleString()}`
                          : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteSavedConversation(conversation.id)}
                      aria-label="Delete saved conversation"
                      style={{
                        border: "1px solid #536170",
                        borderRadius: "8px",
                        padding: "7px 10px",
                        background: "#20252B",
                        color: "#F1F5F9",
                        cursor: "pointer",
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Quick action cards */}
        <section className="quick-actions">
          <h2>What would you like to do?</h2>

          <div className="action-container">
            <div
              className="action-card"
              role="button"
              tabIndex={0}
              onClick={openDocumentSection}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openDocumentSection();
                }
              }}
              style={{ cursor: "pointer" }}
            >
              <span>📄</span>
              <h3>Understand a document</h3>
              <p>
                Upload a document and understand it in your language.
              </p>
            </div>

            <div
              className="action-card"
              role="button"
              tabIndex={0}
              onClick={openComplaintSection}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openComplaintSection();
                }
              }}
              style={{ cursor: "pointer" }}
            >
              <span>📝</span>
              <h3>Create a complaint</h3>
              <p>
                Explain your problem and prepare a complaint letter.
              </p>
            </div>

            <div
              className="action-card"
              role="button"
              tabIndex={0}
              onClick={openEmailSection}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openEmailSection();
                }
              }}
              style={{ cursor: "pointer" }}
            >
              <span>✉️</span>
              <h3>Draft an email</h3>
              <p>
                Create a professional email using your voice.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;