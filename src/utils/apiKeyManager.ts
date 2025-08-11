// API key management for provider failover
export interface ApiKeyManager {
  providerName: string;
  apiKeys: string[];
  currentKeyIndex: number;
  failureCounts: Map<string, number>;
  maxFailures: number;
}

// Global store for API key managers
const apiKeyManagers = new Map<string, ApiKeyManager>();

/**
 * Create or get API key manager for a provider
 */
export function getApiKeyManager(providerName: string, apiKeys: string[], maxFailures: number = 5): ApiKeyManager {
  if (!apiKeyManagers.has(providerName)) {
    const manager: ApiKeyManager = {
      providerName,
      apiKeys,
      currentKeyIndex: 0,
      failureCounts: new Map(),
      maxFailures,
    };
    
    // Initialize failure counts for all keys
    apiKeys.forEach(key => {
      manager.failureCounts.set(key, 0);
    });
    
    apiKeyManagers.set(providerName, manager);
  }
  
  return apiKeyManagers.get(providerName)!;
}

/**
 * Get current active API key for a provider
 */
export function getCurrentApiKey(providerName: string): string | null {
  const manager = apiKeyManagers.get(providerName);
  if (!manager || manager.apiKeys.length === 0) {
    return null;
  }
  
  return manager.apiKeys[manager.currentKeyIndex];
}

/**
 * Record a failure for the current API key and switch to next if needed
 */
export function recordFailure(providerName: string): boolean {
  const manager = apiKeyManagers.get(providerName);
  if (!manager || manager.apiKeys.length <= 1) {
    return false; // No failover available
  }
  
  const currentKey = manager.apiKeys[manager.currentKeyIndex];
  const currentFailures = manager.failureCounts.get(currentKey) || 0;
  
  manager.failureCounts.set(currentKey, currentFailures + 1);
  
  // Check if we need to switch to next key
  if (currentFailures + 1 >= manager.maxFailures) {
    // Reset failure count for current key
    manager.failureCounts.set(currentKey, 0);
    
    // Move to next key
    manager.currentKeyIndex = (manager.currentKeyIndex + 1) % manager.apiKeys.length;
    
    console.log(`🔄 Provider "${providerName}": API key failed ${manager.maxFailures} times, switching to key ${manager.currentKeyIndex + 1}/${manager.apiKeys.length}`);
    
    return true; // Key was switched
  }
  
  return false; // Key not switched yet
}

/**
 * Record a success for the current API key (reset failure count)
 */
export function recordSuccess(providerName: string): void {
  const manager = apiKeyManagers.get(providerName);
  if (!manager) {
    return;
  }
  
  const currentKey = manager.apiKeys[manager.currentKeyIndex];
  manager.failureCounts.set(currentKey, 0);
}

/**
 * Reset all API key managers (for testing or reconfiguration)
 */
export function resetAllManagers(): void {
  apiKeyManagers.clear();
}

/**
 * Get failure count for current API key
 */
export function getCurrentKeyFailureCount(providerName: string): number {
  const manager = apiKeyManagers.get(providerName);
  if (!manager || manager.apiKeys.length === 0) {
    return 0;
  }
  
  const currentKey = manager.apiKeys[manager.currentKeyIndex];
  return manager.failureCounts.get(currentKey) || 0;
}

/**
 * Force switch to next API key for a provider
 */
export function forceSwitchKey(providerName: string): boolean {
  const manager = apiKeyManagers.get(providerName);
  if (!manager || manager.apiKeys.length <= 1) {
    return false;
  }
  
  // Reset failure count for current key
  const currentKey = manager.apiKeys[manager.currentKeyIndex];
  manager.failureCounts.set(currentKey, 0);
  
  // Move to next key
  manager.currentKeyIndex = (manager.currentKeyIndex + 1) % manager.apiKeys.length;
  
  console.log(`🔄 Provider "${providerName}": Manually switching to key ${manager.currentKeyIndex + 1}/${manager.apiKeys.length}`);
  
  return true;
}