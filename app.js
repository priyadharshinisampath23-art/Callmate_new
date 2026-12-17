
const $ = id => document.getElementById(id);

const screens = [
  "homeScreen",
  "incomingScreen",
  "callScreen",
  "endedScreen"
];

let recognition = null;
let callActive = false;
let isHeld = false;
let isMuted = false;
let isProcessing = false;
let isSpeaking = false;
let isListening = false;
let callStartedAt = 0;
let timerInterval = null;
let lastReply = "";
let conversation = [];
let volume = 1;
let selectedTopic = "Daily Conversation";
let selectedLevel = "Beginner";
let selectedLanguage = "auto";

const SpeechRecognition =
  window.SpeechRecognition ||
  window.webkitSpeechRecognition;

function showScreen(id) {
  screens.forEach(screen => {
    $(screen).classList.toggle("active", screen === id);
  });
}

function setStatus(text, active = false) {
  $("statusText").textContent = text;
  $("wave").classList.toggle("active", active);
}

function addMessage(speaker, text) {
  const message = document.createElement("div");
  message.className = "message";

  const name = document.createElement("strong");
  name.textContent = speaker + ": ";

  const content = document.createElement("span");
  content.textContent = text;

  message.append(name, content);
  $("transcript").appendChild(message);

  $("transcript").scrollTop =
    $("transcript").scrollHeight;
}

function getRecognitionLanguage() {
  if (selectedLanguage === "tamil") return "ta-IN";
  return "en-IN";
}

function stopListening() {
  if (!recognition) return;

  try {
    recognition.stop();
  } catch (error) {
    console.log("Recognition stop:", error);
  }
}

function startListening() {
  if (
    !callActive ||
    isHeld ||
    isMuted ||
    isProcessing ||
    isSpeaking ||
    !recognition
  ) return;

  try {
    recognition.lang = getRecognitionLanguage();
    recognition.start();
  } catch (error) {
    console.log("Recognition start:", error);
  }
}

function createRecognition() {
  if (!SpeechRecognition) {
    setStatus(
      "Speech recognition is not supported in this browser."
    );
    return false;
  }

  recognition = new SpeechRecognition();

  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.lang = getRecognitionLanguage();

  recognition.onstart = () => {
    isListening = true;

    if (!isProcessing && !isSpeaking && !isHeld) {
      setStatus("Listening to you...", true);
    }
  };

  recognition.onresult = async event => {
    let finalText = "";

    for (
      let i = event.resultIndex;
      i < event.results.length;
      i++
    ) {
      if (event.results[i].isFinal) {
        finalText += event.results[i][0].transcript;
      }
    }

    finalText = finalText.trim();

    if (!finalText || isProcessing || !callActive) {
      return;
    }

    await processUserMessage(finalText);
  };

  recognition.onerror = event => {
    console.log("Speech recognition:", event.error);

    if (event.error === "not-allowed" ||
        event.error === "service-not-allowed") {
      setStatus("Microphone permission denied.");
      return;
    }

    if (event.error === "audio-capture") {
      setStatus("Microphone unavailable.");
      return;
    }

    if (event.error === "network") {
      setStatus("Speech recognition network issue. Retrying...");
      return;
    }

    if (event.error === "no-speech") {
      setStatus("Still listening...", true);
    }
  };

  recognition.onend = () => {
    isListening = false;

    if (
      callActive &&
      !isHeld &&
      !isMuted &&
      !isProcessing &&
      !isSpeaking
    ) {
      setTimeout(startListening, 400);
    }
  };

  return true;
}

function getSpeechLanguage(text) {
  if (selectedLanguage === "tamil") return "ta-IN";
  if (selectedLanguage === "thanglish") return "en-IN";

  if (selectedLanguage === "english") return "en-IN";

  if (/[\u0B80-\u0BFF]/.test(text)) {
    return "ta-IN";
  }

  return "en-IN";
}

function speak(text, callback) {
  if (!("speechSynthesis" in window)) {
    setStatus("Voice playback is unavailable.");
    callback?.();
    return;
  }

  speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);

  utterance.lang = getSpeechLanguage(text);
  utterance.volume = volume;

  if (selectedLevel === "Beginner") {
    utterance.rate = 0.88;
  } else if (selectedLevel === "Advanced") {
    utterance.rate = 1.03;
  } else {
    utterance.rate = 0.95;
  }

  utterance.pitch = 1.0;

  utterance.onstart = () => {
    isSpeaking = true;
    setStatus("Riya is speaking...", true);
  };

  utterance.onend = () => {
    isSpeaking = false;

    if (callActive && !isHeld) {
      setStatus("Listening to you...", true);
      callback?.();
      startListening();
    }
  };

  utterance.onerror = error => {
    console.log("Speech output:", error.error);
    isSpeaking = false;

    if (callActive && !isHeld) {
      setStatus("Voice playback interrupted. Listening...", true);
      startListening();
    }
  };

  speechSynthesis.speak(utterance);
}

async function askRiya(message) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message,
      history: conversation.slice(-20),
      topic: selectedTopic,
      level: selectedLevel,
      language: selectedLanguage
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "AI service unavailable.");
  }

  return data.reply;
}

async function processUserMessage(message) {
  if (isProcessing || !callActive) return;

  isProcessing = true;
  stopListening();

  addMessage("You", message);

  conversation.push({
    role: "user",
    content: message
  });

  setStatus("Riya is thinking...", true);

  try {
    const reply = await askRiya(message);

    if (!callActive) return;

    lastReply = reply;

    conversation.push({
      role: "assistant",
      content: reply
    });

    addMessage("Riya", reply);

    isProcessing = false;
    speak(reply);

  } catch (error) {
    console.error(error);

    if (callActive) {
      const errorMessage =
        "I'm having trouble reaching the AI service right now. Please try speaking again.";

      addMessage("CallMate", errorMessage);
      setStatus("AI service unavailable. Try again.");

      isProcessing = false;
      startListening();
    }

  } finally {
    isProcessing = false;
  }
}

function startTimer() {
  callStartedAt = Date.now();

  timerInterval = setInterval(() => {
    if (!callActive || isHeld) return;

    const seconds = Math.floor(
      (Date.now() - callStartedAt) / 1000
    );

    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;

    $("callTimer").textContent =
      String(minutes).padStart(2, "0") + ":" +
      String(remaining).padStart(2, "0");

  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function getGreeting() {
  if (selectedLanguage === "tamil") {
    return "ஹாய்! நான் ரியா. எப்படி இருக்கீங்க?";
  }

  if (selectedLanguage === "thanglish") {
    return "Hey! Naan Riya. Eppadi irukka?";
  }

  return "Hey! I'm Riya. How are you doing today?";
}

async function answerCall() {
  if (!navigator.mediaDevices?.getUserMedia) {
    alert("This browser does not support microphone access.");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true
    });

    // Release this permission-check stream.
    // SpeechRecognition manages its own microphone session.
    stream.getTracks().forEach(track => track.stop());

    if (!createRecognition()) return;

    showScreen("callScreen");

    callActive = true;
    isHeld = false;
    isMuted = false;
    isProcessing = false;
    isSpeaking = false;
    conversation = [];
    lastReply = "";

    $("transcript").replaceChildren();
    $("callTimer").textContent = "00:00";
    $("muteBtn").classList.remove("selected");
    $("holdBtn").classList.remove("selected");

    startTimer();

    const greeting = getGreeting();

    addMessage("Riya", greeting);

    speak(greeting);

  } catch (error) {
    console.error(error);

    alert(
      "Microphone permission is required. Please allow microphone access and try again."
    );
  }
}

function endCall() {
  callActive = false;
  isHeld = false;
  isProcessing = false;
  isSpeaking = false;
  isListening = false;

  stopTimer();
  stopListening();

  if (recognition) {
    recognition.onend = null;
    recognition.onresult = null;

    try {
      recognition.abort();
    } catch (error) {
      console.log(error);
    }

    recognition = null;
  }

  if ("speechSynthesis" in window) {
    speechSynthesis.cancel();
  }

  $("finalDuration").textContent =
    "Call duration: " + $("callTimer").textContent;

  showScreen("endedScreen");
}

// Start call
$("startBtn").addEventListener("click", () => {
  selectedTopic = $("topic").value;
  selectedLevel = $("level").value;
  selectedLanguage = $("language").value;

  showScreen("incomingScreen");
});

// Incoming call
$("answerBtn").addEventListener("click", answerCall);

$("declineBtn").addEventListener("click", () => {
  showScreen("homeScreen");
});

// Mute
$("muteBtn").addEventListener("click", () => {
  isMuted = !isMuted;

  $("muteBtn").classList.toggle("selected", isMuted);

  if (isMuted) {
    stopListening();
    setStatus("Microphone muted.");
  } else {
    setStatus("Listening to you...", true);
    startListening();
  }
});

// Hold
$("holdBtn").addEventListener("click", () => {
  isHeld = !isHeld;

  $("holdBtn").classList.toggle("selected", isHeld);

  if (isHeld) {
    stopListening();
    speechSynthesis.cancel();
    isSpeaking = false;
    setStatus("Call on hold.");
  } else {
    setStatus("Listening to you...", true);
    startListening();
  }
});

// Repeat Riya's previous response
$("repeatBtn").addEventListener("click", () => {
  if (!lastReply || !callActive || isHeld) return;

  stopListening();
  speak(lastReply);
});

// Speak button: restart listening
$("speakBtn").addEventListener("click", () => {
  if (!callActive || isHeld || isMuted) return;

  speechSynthesis.cancel();
  isSpeaking = false;

  startListening();
});

// End call
$("endBtn").addEventListener("click", endCall);

// Volume
$("volume").addEventListener("input", event => {
  volume = Number(event.target.value);
});

// Output selection
$("outputMode").addEventListener("change", event => {
  const mode = event.target.value;

  if (mode === "bluetooth") {
    setStatus(
      "Bluetooth routing depends on your browser and connected device."
    );
  } else if (mode === "speaker") {
    setStatus("Speaker mode selected.");
  } else {
    setStatus("Normal call mode selected.");
  }
});

// Keypad
$("keypadBtn").addEventListener("click", () => {
  $("keypad").classList.toggle("hidden");
});

$("keypad").addEventListener("click", event => {
  if (event.target.tagName === "BUTTON") {
    $("keypadDisplay").textContent += event.target.textContent;
  }
});

// Return home
$("homeBtn").addEventListener("click", () => {
  showScreen("homeScreen");
});

// Register PWA service worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js")
      .catch(error => console.error("PWA:", error));
  });
}

// Browser compatibility
if (!SpeechRecognition) {
  $("startBtn").addEventListener("click", () => {
    // Actual warning is shown when answering.
  });
                              }
      
