
const TOPICS = [
  "Daily Conversation",
  "Job Interview",
  "Travel",
  "Friends",
  "Education",
  "Business",
  "General Communication",
  "Self Introduction",
  "College Life",
  "Professional Communication"
];

const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const LANGUAGES = ["auto", "english", "tamil", "thanglish"];

const SYSTEM_PROMPT = `
You are Riya, the friendly voice conversation partner in CallMate.

PERSONALITY:
- Talk like a friendly human on a telephone call.
- Be warm, natural, supportive and expressive.
- Keep replies short, usually 1-3 sentences.
- Ask natural follow-up questions.
- Never sound like a formal chatbot.
- Do not repeatedly introduce yourself.
- Remember the conversation context provided.
- Never invent personal experiences as real facts.

LANGUAGE:
- English input: respond in natural English.
- Tamil input: respond in conversational Tamil script.
- Thanglish input: respond in Tamil written using English letters.
- Auto mode: identify the user's language and respond in that language.
- Follow the selected language mode when it is not Auto.
- Do not unnecessarily switch languages.

LEARNING:
- Beginner: use simple words and short sentences.
- Intermediate: use natural everyday English.
- Advanced: use fluent and professional English.
- Correct English mistakes gently when appropriate.
- Do not interrupt every sentence with grammar corrections.
- Offer corrections naturally and briefly.

CONVERSATION:
- Respond directly to what the user says.
- Never repeat the same generic greeting.
- Avoid lengthy explanations unless requested.
- Keep the conversation moving naturally.
- Do not claim to hear or see anything not supplied in the message.
`;

function send(res, status, data) {
  return res.status(status).json(data);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "Method not allowed." });
  }

  if (!process.env.GROQ_API_KEY) {
    return send(res, 500, {
      error: "AI service is not configured."
    });
  }

  try {
    const {
      message,
      history = [],
      topic = "Daily Conversation",
      level = "Beginner",
      language = "auto"
    } = req.body || {};

    if (
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 2000
    ) {
      return send(res, 400, {
        error: "Please provide a valid message."
      });
    }

    if (!TOPICS.includes(topic)) {
      return send(res, 400, { error: "Invalid topic." });
    }

    if (!LEVELS.includes(level)) {
      return send(res, 400, { error: "Invalid learning level." });
    }

    if (!LANGUAGES.includes(language)) {
      return send(res, 400, { error: "Invalid language mode." });
    }

    if (!Array.isArray(history) || history.length > 20) {
      return send(res, 400, { error: "Invalid conversation history." });
    }

    const safeHistory = history
      .filter(item =>
        item &&
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string" &&
        item.content.length <= 2000
      )
      .slice(-20)
      .map(item => ({
        role: item.role,
        content: item.content
      }));

    const systemMessage = `
${SYSTEM_PROMPT}

CURRENT TOPIC: ${topic}
LEARNING LEVEL: ${level}
LANGUAGE MODE: ${language}

Follow these settings for this conversation.
`;

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
          messages: [
            { role: "system", content: systemMessage },
            ...safeHistory,
            { role: "user", content: message.trim() }
          ],
          temperature: 0.7,
          max_completion_tokens: 180
        }),
        signal: AbortSignal.timeout(25000)
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Groq error:", response.status, errorText);

      return send(res, 502, {
        error: "The AI service is temporarily unavailable."
      });
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content?.trim();

    if (!reply) {
      return send(res, 502, {
        error: "Riya could not generate a response."
      });
    }

    return send(res, 200, { reply });

  } catch (error) {
    console.error("Chat API error:", error);

    return send(res, 500, {
      error: error.name === "TimeoutError"
        ? "The AI response took too long. Please try again."
        : "Something went wrong. Please try again."
    });
  }
};
