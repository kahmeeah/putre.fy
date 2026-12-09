const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "burials.json");
const app = express();

app.use(express.static("public"));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

let latestData = {
  type: "sensorData",
  tvoc: 0,
  eco2: 400,
  temp: 0,
  rh: 0,
  press: 0,
  bioMv: 0,
};

// Track active WebRTC broadcaster socket
let broadcasterSocket = null;

// Load or initialize scrambled phrase archive
const SEED_ARCHIVE = [
  // Original seeds (grouped)
  ["all flesh", "rots"],
  ["no longer", "can feel", "the sunlight", "sugar", "it remembers"],
  ["of softness", "is just", "the beginning", "the way", "giving"],
  ["underneath", "everything", "is turning", "the skin", "already"],
  ["was sweet", "becomes", "ash", "what", "then breath"],

  // Visceral verbs & organic collapse
  ["bruising", "slowly", "the pulp", "collapses", "inward"],
  ["fermenting", "warm", "sweetness", "turns", "sharp", "and sour"],
  ["weeping", "clear", "juice", "seeps", "through", "split skin"],
  ["curling", "at the edges", "drying", "hollow", "brittle"],
  ["dissolving", "quietly", "into dark", "wet", "earth"],
  ["swelling", "heavy", "before", "it ruptures", "open"],
  ["shrinking", "tight", "wrinkled", "around", "the pit"],
  ["blooming", "pale", "mold", "creeps", "across", "the bruise"],

  // Sensory adjectives & residual memory
  ["bruised", "heavy", "overripe", "yielding", "to touch"],
  ["fermented", "heady", "thick", "lingering", "in warm air"],
  ["sunken", "hollow", "blackened", "still", "holding", "heat"],
  ["translucent", "thin", "fragile", "peeling", "away"],
  ["bitter", "pungent", "dense", "unraveling", "hour", "by hour"],
  ["damp", "velvet", "spores", "settling", "into", "creases"],
  ["withered", "quiet", "tallow", "fading", "from", "gold", "to umber"]
];

let burialArchive = [...SEED_ARCHIVE];
try {
  if (fs.existsSync(DB_PATH)) {
    const saved = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    if (Array.isArray(saved) && saved.length > 0) burialArchive = saved;
  }
} catch (err) {
  console.error("Archive read error:", err.message);
}

function saveArchive() {
  fs.writeFile(DB_PATH, JSON.stringify(burialArchive, null, 2), (err) => {
    if (err) console.error("Archive write error:", err.message);
  });
}

// Quantized GoEmotions transformer model
let classifierPromise = null;

async function getEmotionClassifier() {
  if (!classifierPromise) {
    classifierPromise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      console.log("Loading ONNX emotion model...");
      const pipe = await pipeline(
        "text-classification",
        "SamLowe/roberta-base-go_emotions-onnx",
        { dtype: "q8" }
      );
      console.log("Emotion model ready.");
      return pipe;
    })();
  }
  return classifierPromise;
}

getEmotionClassifier().catch((err) => console.error("Model load error:", err));

const LABEL_TO_MOOD = {
  anger: "angry", annoyance: "angry", disapproval: "angry", disgust: "angry",
  joy: "happy", love: "happy", amusement: "happy", excitement: "happy",
  gratitude: "happy", admiration: "happy", optimism: "happy", pride: "happy",
  relief: "happy", caring: "happy",
  sadness: "sad", grief: "sad", disappointment: "sad", remorse: "sad",
  embarrassment: "sad", fear: "sad", nervousness: "sad",
  neutral: "neutral", curiosity: "neutral", realization: "neutral",
  confusion: "neutral", surprise: "neutral", desire: "neutral"
};

async function classifyPhrase(text) {
  try {
    const classifier = await getEmotionClassifier();
    const results = await classifier(text, { top_k: 5 });
    const predictions = Array.isArray(results[0]) ? results[0] : results;

    const bucketScores = { angry: 0, happy: 0, sad: 0, neutral: 0 };
    for (const pred of predictions) {
      const mood = LABEL_TO_MOOD[pred.label] || "neutral";
      bucketScores[mood] += pred.score;
    }

    let bestMood = "neutral";
    let bestScore = -1;
    for (const [mood, score] of Object.entries(bucketScores)) {
      if (score > bestScore) {
        bestScore = score;
        bestMood = mood;
      }
    }

    return {
      mood: bestMood,
      intensity: Math.min(1.0, Math.max(0.35, bestScore))
    };
  } catch (err) {
    return { mood: "neutral", intensity: 0.5 };
  }
}

const GLUE_WORDS = new Set([
  // Pronouns & contractions
  "i", "im", "i'm", "ive", "i've", "id", "i'd", "ill", "i'll",
  "me", "my", "you", "youre", "you're", "your", "we", "we're", "our",
  "he", "she", "it", "its", "it's", "they", "theyre", "they're", "their",
  "this", "that", "these", "those",
  // Articles & determiners
  "a", "an", "the", "all", "no", "some", "any", "every",
  // Short verbs / auxiliaries
  "is", "am", "are", "was", "were", "be", "been", "being",
  "has", "have", "had", "do", "does", "did", "will", "would", "can", "could", "should",
  // Prepositions & conjunctions
  "at", "by", "for", "from", "in", "into", "of", "on", "onto", "out", "over",
  "to", "under", "up", "with", "as", "and", "but", "or", "nor", "so", "yet",
  "if", "then", "than", "when", "while", "until", "before", "after", "not", "just", "very"
]);

function scrambleWords(text) {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length <= 1) return rawWords;

  // Group glue words forward onto the next meaningful word
  const chunks = [];
  let buffer = [];

  for (const word of rawWords) {
    const clean = word.replace(/[^a-z0-9']/gi, "").toLowerCase();
    buffer.push(word);

    if (!GLUE_WORDS.has(clean)) {
      chunks.push(buffer.join(" "));
      buffer = [];
    }
  }

  // If the sentence ended with trailing glue words (e.g. "where are you"), attach to the last chunk
  if (buffer.length > 0) {
    if (chunks.length > 0) {
      chunks[chunks.length - 1] += " " + buffer.join(" ");
    } else {
      chunks.push(buffer.join(" "));
    }
  }

  if (chunks.length <= 1) return chunks;

  // Fisher-Yates shuffle on the grouped chunks
  const shuffled = [...chunks];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  if (shuffled.join(" ") === chunks.join(" ")) {
    shuffled.push(shuffled.shift());
  }

  return shuffled;
}

const WEBRTC_SIGNAL_TYPES = new Set([
  "broadcaster-ready",
  "viewer-join",
  "webrtc-offer",
  "webrtc-answer",
  "webrtc-ice"
]);

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({
    type: "initialState",
    state: latestData,
    archive: burialArchive,
    broadcasterOnline: Boolean(broadcasterSocket && broadcasterSocket.readyState === 1)
  }));

  ws.on("message", async (rawMessage) => {
    try {
      const msg = JSON.parse(rawMessage.toString());
      if (msg.type === "ping") return;

      // WebRTC signaling relay between broadcast.html and viewer index.html clients
      if (WEBRTC_SIGNAL_TYPES.has(msg.type)) {
        if (msg.type === "broadcaster-ready") {
          broadcasterSocket = ws;
        }
        const outgoingSignal = JSON.stringify(msg);
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === 1) {
            client.send(outgoingSignal);
          }
        });
        return;
      }

      if (msg.type === "sensorData") {
        latestData = msg;
        const outgoing = JSON.stringify(msg);
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === 1) {
            client.send(outgoing);
          }
        });
      }

      if (msg.type === "offering" && typeof msg.text === "string") {
        const clean = msg.text.trim().slice(0, 120);
        if (clean.length > 0) {
          const scrambled = scrambleWords(clean.toLowerCase());
          const { mood, intensity } = await classifyPhrase(clean);

          // Save scrambled words to archive for Traces mode
          burialArchive.push(scrambled);
          if (burialArchive.length > 200) burialArchive.shift();
          saveArchive();

          // Preserve clicked dark-spot coordinates if provided
          const anchor =
            msg.anchor &&
            typeof msg.anchor.x === "number" &&
            typeof msg.anchor.y === "number"
              ? { x: msg.anchor.x, y: msg.anchor.y }
              : null;

          // Broadcast live burial to everyone currently connected
          const broadcast = JSON.stringify({
            type: "buriedBroadcast",
            words: scrambled,
            mood,
            intensity,
            anchor
          });

          wss.clients.forEach((client) => {
            if (client.readyState === 1) {
              client.send(broadcast);
            }
          });
        }
      }
    } catch (err) {
      console.error("Invalid JSON:", err.message);
    }
  });

  ws.on("close", () => {
    if (ws === broadcasterSocket) {
      broadcasterSocket = null;
    }
  });
});

server.listen(PORT, () => {
  console.log(`Express + WebSocket relay listening on port ${PORT}`);
});