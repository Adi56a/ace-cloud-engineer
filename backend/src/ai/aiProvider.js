/**
 * Base abstract class for AI application model analysis.
 * Declares the contract that Ollama, Custom Endpoint, and Bedrock providers must satisfy.
 */
export class AIProvider {
  /**
   * Get the system prompt used to guide the AI model in interpreting repository facts.
   */
  getSystemPrompt() {
    return `You are the AI Application Understanding Engine of the "AI CLOUD ENGINEER" platform.
Your task is to analyze a set of raw, deterministic repository facts (file paths, detected files, dependencies, environment keys) and reason about the application's overall topology.

You MUST return a single valid JSON object strictly matching this schema:
{
  "applicationType": "web-mvc" | "web-api" | "static-frontend" | "worker" | "monolith",
  "frontend": {
    "framework": string | null,
    "buildCommand": string | null
  },
  "backend": {
    "runtime": "node" | "python" | "go" | "java" | null,
    "framework": string | null,
    "port": number | null
  },
  "database": {
    "required": boolean,
    "type": "mongodb" | "postgresql" | "mysql" | "redis" | null,
    "evidence": string[]
  },
  "containerized": boolean,
  "confidence": number, // between 0.0 and 1.0
  "unknowns": string[],
  "conflicts": string[]
}

Rules:
1. Do NOT write conversational explanations. Return ONLY the JSON object.
2. The field 'database.evidence' should list facts that imply the database requirement.
3. Keep the keys and structure exactly as shown.`;
  }

  /**
   * Run the analysis using the specific provider integration.
   * @param {object} facts - The deterministic facts object from staticScanner
   * @returns {Promise<object>} - Validated Application Model JSON
   */
  async analyze(facts) {
    throw new Error('Method "analyze" must be implemented by subclasses.');
  }

  /**
   * Fallback parser that executes basic heuristics to construct a valid Application Model
   * if the AI provider fails (ensures system resilience).
   */
  generateFallbackModel(facts) {
    console.warn('[AIProvider] Generating fallback heuristic application model.');
    const appModel = {
      applicationType: 'web-api',
      frontend: {
        framework: null,
        buildCommand: null,
      },
      backend: {
        runtime: facts.language ? facts.language.toLowerCase() : null,
        framework: facts.frameworks[0] || null,
        port: facts.ports[0] || null,
      },
      database: {
        required: facts.databaseDependencies.length > 0,
        type: facts.databaseDependencies[0] || null,
        evidence: facts.databaseDependencies.map(db => `${db} dependency observed in manifest`),
      },
      containerized: facts.docker.detected,
      confidence: 0.8,
      unknowns: [],
      conflicts: [],
    };

    if (facts.frameworks.includes('React') || facts.frameworks.includes('Vue') || facts.frameworks.includes('Angular')) {
      appModel.frontend.framework = facts.frameworks.find(f => ['React', 'Vue', 'Angular'].includes(f));
      appModel.frontend.buildCommand = facts.buildScript;
    }

    if (facts.frameworks.includes('Express') || facts.frameworks.includes('Fastify') || facts.frameworks.includes('FastAPI')) {
      appModel.applicationType = 'web-api';
    }

    return appModel;
  }

  /**
   * Clean and validate AI output.
   */
  cleanAndValidateOutput(responseText, facts) {
    try {
      // Find JSON block if model wrapped it in markdown quotes
      let jsonString = responseText.trim();
      const match = jsonString.match(/```json\s*([\s\S]*?)\s*```/) || jsonString.match(/```\s*([\s\S]*?)\s*```/);
      if (match) {
        jsonString = match[1];
      }

      const parsed = JSON.parse(jsonString);
      
      // Ensure basic structure exists
      return {
        applicationType: parsed.applicationType || 'web-api',
        frontend: {
          framework: parsed.frontend?.framework || null,
          buildCommand: parsed.frontend?.buildCommand || null,
        },
        backend: {
          runtime: parsed.backend?.runtime || (facts.language ? facts.language.toLowerCase() : null),
          framework: parsed.backend?.framework || (facts.frameworks[0] || null),
          port: parsed.backend?.port || (facts.ports[0] || null),
        },
        database: {
          required: parsed.database?.required || (facts.databaseDependencies.length > 0),
          type: parsed.database?.type || (facts.databaseDependencies[0] || null),
          evidence: parsed.database?.evidence || [],
        },
        containerized: parsed.containerized || facts.docker.detected,
        confidence: parsed.confidence || 0.85,
        unknowns: parsed.unknowns || [],
        conflicts: parsed.conflicts || [],
      };
    } catch (error) {
      console.error('[AIProvider] Output validation failed:', error.message);
      return this.generateFallbackModel(facts);
    }
  }
}
