import { AIProvider } from './aiProvider.js';

export class OllamaProvider extends AIProvider {
  /**
   * @param {string} host - Ollama endpoint (e.g. 'http://localhost:11434')
   * @param {string} model - The model name (e.g., 'llama3', 'mistral', 'codellama')
   */
  constructor(host = 'http://localhost:11434', model = 'llama3') {
    super();
    this.host = host;
    this.model = model;
  }

  async analyze(facts) {
    const systemPrompt = this.getSystemPrompt();
    const userPrompt = `Here are the deterministic facts discovered from static scanning:
${JSON.stringify(facts, null, 2)}`;

    try {
      console.log(`[OllamaProvider] Connecting to Ollama at ${this.host} using model "${this.model}"...`);
      const response = await fetch(`${this.host}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          format: 'json', // Forces Ollama to output JSON
          stream: false,
        }),
      });

      if (!response.ok) {
        throw new Error(`Ollama HTTP error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      const content = data.message?.content || '';
      console.log('[OllamaProvider] Response received successfully.');
      
      return this.cleanAndValidateOutput(content, facts);
    } catch (error) {
      console.warn(`[OllamaProvider] Analysis query failed: ${error.message}. Falling back to heuristic model.`);
      return this.generateFallbackModel(facts);
    }
  }
}
