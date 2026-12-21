import { AIProvider } from './aiProvider.js';
import { getCredential } from '../secrets/keychainService.js';

export class CustomEndpointProvider extends AIProvider {
  /**
   * @param {string} endpointUrl - Custom OpenAI-compatible chat completion URL
   * @param {string} model - The model identifier to use (e.g., 'gpt-4o', 'mistral-large')
   */
  constructor(endpointUrl, model = 'gpt-4o') {
    super();
    this.endpointUrl = endpointUrl;
    this.model = model;
  }

  async analyze(facts) {
    // Load credentials strictly from local keychain
    const apiKey = getCredential('openrouter', 'api_key') || getCredential('custom-ai', 'api_key');
    const apiSecret = getCredential('openrouter', 'api_secret') || getCredential('custom-ai', 'api_secret') || '';
    
    if (!this.endpointUrl) {
      console.warn('[CustomProvider] Warning: No custom endpoint URL configured. Using fallback.');
      return this.generateFallbackModel(facts);
    }

    const systemPrompt = this.getSystemPrompt();
    const userPrompt = `Here are the deterministic facts discovered from static scanning:
${JSON.stringify(facts, null, 2)}`;

    try {
      console.log(`[CustomProvider] Sending request to endpoint "${this.endpointUrl}" using model "${this.model}"...`);
      
      const headers = {
        'Content-Type': 'application/json',
      };

      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }
      
      // OpenRouter ranking and attribution headers
      headers['HTTP-Referer'] = 'http://localhost:5173';
      headers['X-Title'] = 'AI Cloud Engineer';

      // Support custom API secrets or additional headers if configured locally
      if (apiSecret) {
        headers['X-API-Secret'] = apiSecret;
      }

      const requestPayload = {
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.2,
      };

      // Try with response_format first
      let response = await fetch(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...requestPayload,
          response_format: { type: 'json_object' },
        }),
      });

      // If the model on OpenRouter does not support response_format: json_object (common 400 error on open-source models), retry without it
      if (!response.ok && response.status === 400) {
        const errText = await response.text().catch(() => '');
        console.warn(`[CustomProvider] Model rejected response_format (${errText}). Retrying with prompt-enforced JSON...`);
        response = await fetch(this.endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestPayload),
        });
      }

      if (!response.ok) {
        const errorDetails = await response.text().catch(() => '');
        throw new Error(`Custom Endpoint HTTP error: ${response.status} ${response.statusText} ${errorDetails}`);
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content || '';
      console.log('[CustomProvider] Response received successfully.');

      return this.cleanAndValidateOutput(content, facts);
    } catch (error) {
      console.warn(`[CustomProvider] Query failed: ${error.message}. Falling back to heuristic model.`);
      return this.generateFallbackModel(facts);
    }
  }
}
