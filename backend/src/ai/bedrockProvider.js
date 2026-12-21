import crypto from 'crypto';
import { AIProvider } from './aiProvider.js';
import { getCredential } from '../secrets/keychainService.js';

export class BedrockProvider extends AIProvider {
  /**
   * @param {string} modelId - Bedrock Model ID (e.g., 'meta.llama3-70b-instruct-v1:0', 'anthropic.claude-3-sonnet-20240229-v1:0')
   * @param {string} region - AWS Region (defaults to 'us-east-1')
   */
  constructor(modelId = 'meta.llama3-70b-instruct-v1:0', region = 'us-east-1') {
    super();
    this.modelId = modelId;
    this.region = region;
  }

  async analyze(facts) {
    // Load credentials strictly from local keychain
    const accessKeyId = getCredential('bedrock', 'aws_access_key_id');
    const secretAccessKey = getCredential('bedrock', 'aws_secret_access_key');
    const customRegion = getCredential('bedrock', 'aws_region');

    const region = customRegion || this.region;

    if (!accessKeyId || !secretAccessKey) {
      console.warn('[BedrockProvider] Warning: Missing local AWS credentials in keychain. Using fallback.');
      return this.generateFallbackModel(facts);
    }

    const systemPrompt = this.getSystemPrompt();
    const userPrompt = `Here are the deterministic facts discovered from static scanning:
${JSON.stringify(facts, null, 2)}`;

    try {
      const host = `bedrock-runtime.${region}.amazonaws.com`;
      const path = `/model/${this.modelId}/invoke`;
      const url = `https://${host}${path}`;

      // Construct payload based on model provider (Llama vs Anthropic Claude)
      let bodyString = '';
      if (this.modelId.includes('anthropic')) {
        bodyString = JSON.stringify({
          anthropic_version: 'bedrock-2023-05-31',
          max_tokens: 1000,
          messages: [
            {
              role: 'user',
              content: `${systemPrompt}\n\nAnalyze this data:\n${userPrompt}`,
            },
          ],
          temperature: 0.1,
        });
      } else {
        // Default to Llama format prompt template
        const fullPrompt = `<|begin_of_text|><|start_header_id|>system<|end_header_id|>\n\n${systemPrompt}<|eot_id|><|start_header_id|>user<|end_header_id|>\n\n${userPrompt}<|eot_id|><|start_header_id|>assistant<|end_header_id|>`;
        bodyString = JSON.stringify({
          prompt: fullPrompt,
          max_gen_len: 2048,
          temperature: 0.1,
        });
      }

      console.log(`[BedrockProvider] Invoking AWS Bedrock model "${this.modelId}" in region "${region}"...`);

      // Sign the request using AWS Signature Version 4
      const headers = signAwsRequest({
        method: 'POST',
        host,
        path,
        body: bodyString,
        region,
        service: 'bedrock',
        accessKeyId,
        secretAccessKey,
      });

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: bodyString,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AWS Bedrock HTTP error: ${response.status} ${response.statusText}. Details: ${errorText}`);
      }

      const responseData = await response.json();
      
      // Parse output content depending on model
      let resultText = '';
      if (this.modelId.includes('anthropic')) {
        resultText = responseData.content?.[0]?.text || '';
      } else if (this.modelId.includes('meta')) {
        resultText = responseData.generation || '';
      } else {
        resultText = JSON.stringify(responseData);
      }

      console.log('[BedrockProvider] Invoke completed successfully.');
      return this.cleanAndValidateOutput(resultText, facts);
    } catch (error) {
      console.warn(`[BedrockProvider] Query failed: ${error.message}. Falling back to heuristic model.`);
      return this.generateFallbackModel(facts);
    }
  }
}

/**
 * Perform AWS Signature Version 4 signing for the Bedrock request.
 */
function signAwsRequest({ method, host, path, body, region, service, accessKeyId, secretAccessKey }) {
  const amzDate = new Date().toISOString().replace(/[:\-]|\.\d{3}/g, '');
  const dateStamp = amzDate.substring(0, 8);

  const contentType = 'application/json';
  const hashedPayload = crypto.createHash('sha256').update(body).digest('hex');

  // 1. Canonical Headers
  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-date';

  // 2. Canonical Request
  const canonicalRequest = `${method}\n${path}\n\n${canonicalHeaders}\n${signedHeaders}\n${hashedPayload}`;
  const hashedCanonicalRequest = crypto.createHash('sha256').update(canonicalRequest).digest('hex');

  // 3. String to Sign
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${hashedCanonicalRequest}`;

  // 4. Calculate Signature
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  // 5. Build Authorization Header
  const authorizationHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    'Content-Type': contentType,
    'Host': host,
    'X-Amz-Date': amzDate,
    'Authorization': authorizationHeader,
  };
}

function hmac(key, string) {
  return crypto.createHmac('sha256', key).update(string).digest();
}
