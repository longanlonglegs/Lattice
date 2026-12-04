/* ---------- OpenAI client ---------- */

function outputText(response) {
  if (typeof response.output_text === "string") return response.output_text;
  return (response.output || [])
    .flatMap(item => item.content || [])
    .filter(item => item.type === "output_text")
    .map(item => item.text || "")
    .join("");
}

async function callOpenAI(instructions, payload, name, schema) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: AbortSignal.timeout(90000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-5-mini",
      store: false,
      max_output_tokens: 8000,
      instructions,
      input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify(payload) }] }],
      text: { format: { type: "json_schema", name, strict: true, schema } }
    })
  });
  if (!response.ok) {
    const error = new Error("provider");
    error.provider = true;
    throw error;
  }
  return JSON.parse(outputText(await response.json()));
}

// Embeds a batch of texts with text-embedding-3-small (512 dimensions keeps stored vectors small).
async function callEmbeddings(texts) {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small", input: texts, dimensions: 512 })
  });
  if (!response.ok) {
    const error = new Error("provider");
    error.provider = true;
    throw error;
  }
  const body = await response.json();
  return body.data.slice().sort((a, b) => a.index - b.index).map(item => item.embedding);
}

/* ---------- Response schemas ---------- */

const analysisSchema = {
  type: "object",
  additionalProperties: false,
  required: ["overview", "confidence", "guesses", "contradictions", "gaps"],
  properties: {
    overview: { type: "string" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    guesses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["guess_id", "verdict", "agreement", "agreement_ids", "disagreement", "disagreement_ids", "revision", "suggestions"],
        properties: {
          guess_id: { type: "string" },
          verdict: { type: "string", enum: ["supported", "mixed", "challenged", "untested"] },
          agreement: { type: "string" },
          agreement_ids: { type: "array", items: { type: "string" } },
          disagreement: { type: "string" },
          disagreement_ids: { type: "array", items: { type: "string" } },
          revision: { type: "string" },
          suggestions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["action", "reason", "priority"],
              properties: {
                action: { type: "string" },
                reason: { type: "string" },
                priority: { type: "string", enum: ["now", "next", "later"] }
              }
            }
          }
        }
      }
    },
    contradictions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["evidence_ids", "title", "explanation", "resolve"],
        properties: {
          evidence_ids: { type: "array", items: { type: "string" } },
          title: { type: "string" },
          explanation: { type: "string" },
          resolve: { type: "string" }
        }
      }
    },
    gaps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "explanation", "research", "related_ids"],
        properties: {
          title: { type: "string" },
          explanation: { type: "string" },
          research: { type: "string" },
          related_ids: { type: "array", items: { type: "string" } }
        }
      }
    }
  }
};

const cardsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["source_info", "cards"],
  properties: {
    source_info: {
      type: "object",
      additionalProperties: false,
      required: ["title", "authors", "year", "venue", "doi"],
      properties: {
        title: { type: "string" },
        authors: { type: "array", items: { type: "string" } },
        year: { type: "string" },
        venue: { type: "string" },
        doi: { type: "string" }
      }
    },
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["claim", "short", "quotes"],
        properties: {
          claim: { type: "string" },
          short: { type: "string" },
          quotes: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["quote", "page"],
              properties: { quote: { type: "string" }, page: { type: "string" } }
            }
          }
        }
      }
    }
  }
};

const guessesSchema = {
  type: "object",
  additionalProperties: false,
  required: ["guesses"],
  properties: {
    guesses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["guess", "quote"],
        properties: { guess: { type: "string" }, quote: { type: "string" } }
      }
    }
  }
};

const relationsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "relation", "direction", "confidence", "rationale"],
        properties: {
          id: { type: "string" },
          relation: { type: "string", enum: ["supports", "contradicts", "refines", "same", "explains", "none"] },
          direction: { type: "string", enum: ["a_to_b", "b_to_a", "none"] },
          confidence: { type: "number" },
          rationale: { type: "string" }
        }
      }
    }
  }
};

module.exports = { callOpenAI, callEmbeddings, analysisSchema, cardsSchema, guessesSchema, relationsSchema };
