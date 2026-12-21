import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const SALT_LENGTH = 64;
const KEY_LENGTH = 32;
const ITERATIONS = 100000;

// Resolve the directory where secure credentials will be stored
const getCredentialsDir = () => {
  const customDir = process.env.GEMINI_CONFIG_DIR;
  if (customDir) return customDir;
  return path.join(os.homedir(), '.gemini', 'antigravity-ide');
};

const credentialsDir = getCredentialsDir();
const MASTER_KEY_PATH = path.join(credentialsDir, 'master.key');
const CREDENTIALS_FILE_PATH = path.join(credentialsDir, 'credentials.enc');

// Ensure the directory exists
if (!fs.existsSync(credentialsDir)) {
  fs.mkdirSync(credentialsDir, { recursive: true });
}

/**
 * Get or create the master key for encryption.
 * The key is kept local to the user's home configuration directory.
 */
const getOrCreateMasterKey = () => {
  if (fs.existsSync(MASTER_KEY_PATH)) {
    return fs.readFileSync(MASTER_KEY_PATH);
  }

  // Generate a random master key
  const masterKey = crypto.randomBytes(KEY_LENGTH);
  
  // Save with restricted permissions (chmod 600 equivalent is default for writeFileSync on Windows/macOS)
  fs.writeFileSync(MASTER_KEY_PATH, masterKey, { mode: 0o600 });
  return masterKey;
};

/**
 * Encrypt a plaintext value using the master key.
 */
const encrypt = (plaintext) => {
  const masterKey = getOrCreateMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const salt = crypto.randomBytes(SALT_LENGTH);

  // Derive a strong key from the master key + random salt
  const key = crypto.pbkdf2Sync(masterKey, salt, ITERATIONS, KEY_LENGTH, 'sha512');
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');

  // Pack the payload: salt, iv, authTag, and ciphertext
  return JSON.stringify({
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    authTag: authTag,
    ciphertext: encrypted,
  });
};

/**
 * Decrypt a cipher payload using the master key.
 */
const decrypt = (encryptedPayload) => {
  try {
    const { salt, iv, authTag, ciphertext } = JSON.parse(encryptedPayload);
    const masterKey = getOrCreateMasterKey();

    const key = crypto.pbkdf2Sync(masterKey, Buffer.from(salt, 'hex'), ITERATIONS, KEY_LENGTH, 'sha512');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'hex'));

    decipher.setAuthTag(Buffer.from(authTag, 'hex'));

    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    throw new Error(`Failed to decrypt credentials: ${error.message}`);
  }
};

/**
 * Load all stored credentials.
 */
const loadStore = () => {
  if (!fs.existsSync(CREDENTIALS_FILE_PATH)) {
    return {};
  }
  try {
    const rawData = fs.readFileSync(CREDENTIALS_FILE_PATH, 'utf8');
    if (!rawData.trim()) return {};
    const decryptedData = decrypt(rawData);
    return JSON.parse(decryptedData);
  } catch (error) {
    console.error('[KeychainService] Error loading credentials store, resetting store:', error.message);
    return {};
  }
};

/**
 * Save the entire credentials store.
 */
const saveStore = (store) => {
  const rawString = JSON.stringify(store);
  const encryptedPayload = encrypt(rawString);
  fs.writeFileSync(CREDENTIALS_FILE_PATH, encryptedPayload, { mode: 0o600 });
};

/**
 * Save a credential locally.
 * @param {string} service - The name of the service (e.g., 'bedrock', 'custom-ai')
 * @param {string} key - The key name (e.g., 'aws_secret_access_key', 'api_key')
 * @param {string} value - The secret value to save
 */
export const saveCredential = (service, key, value) => {
  const store = loadStore();
  if (!store[service]) {
    store[service] = {};
  }
  store[service][key] = value;
  saveStore(store);
};

/**
 * Retrieve a locally stored credential.
 * @param {string} service - The service name
 * @param {string} key - The key name
 * @returns {string|null} - The secret value or null if not found
 */
export const getCredential = (service, key) => {
  const store = loadStore();
  if (store[service] && store[service][key]) {
    return store[service][key];
  }
  return null;
};

/**
 * Delete a locally stored credential.
 * @param {string} service - The service name
 * @param {string} key - The key name
 */
export const deleteCredential = (service, key) => {
  const store = loadStore();
  if (store[service] && store[service][key]) {
    delete store[service][key];
    if (Object.keys(store[service]).length === 0) {
      delete store[service];
    }
    saveStore(store);
  }
};

/**
 * Clear all credentials for a service.
 * @param {string} service - The service name
 */
export const clearServiceCredentials = (service) => {
  const store = loadStore();
  if (store[service]) {
    delete store[service];
    saveStore(store);
  }
};
