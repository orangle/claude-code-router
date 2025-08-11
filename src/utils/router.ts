import {
  MessageCreateParamsBase,
  MessageParam,
  Tool,
} from "@anthropic-ai/sdk/resources/messages";
import { get_encoding } from "tiktoken";
import { log } from "./log";
import {
  getApiKeyManager,
  getCurrentApiKey,
  recordSuccess,
  recordFailure,
} from "./apiKeyManager";
import { getRouterConfig } from "./routerManager";

const enc = get_encoding("cl100k_base");

const calculateTokenCount = (
  messages: MessageParam[],
  system: any,
  tools: Tool[]
) => {
  let tokenCount = 0;
  if (Array.isArray(messages)) {
    messages.forEach((message) => {
      if (typeof message.content === "string") {
        tokenCount += enc.encode(message.content).length;
      } else if (Array.isArray(message.content)) {
        message.content.forEach((contentPart: any) => {
          if (contentPart.type === "text") {
            tokenCount += enc.encode(contentPart.text).length;
          } else if (contentPart.type === "tool_use") {
            tokenCount += enc.encode(JSON.stringify(contentPart.input)).length;
          } else if (contentPart.type === "tool_result") {
            tokenCount += enc.encode(
              typeof contentPart.content === "string"
                ? contentPart.content
                : JSON.stringify(contentPart.content)
            ).length;
          }
        });
      }
    });
  }
  if (typeof system === "string") {
    tokenCount += enc.encode(system).length;
  } else if (Array.isArray(system)) {
    system.forEach((item: any) => {
      if (item.type !== "text") return;
      if (typeof item.text === "string") {
        tokenCount += enc.encode(item.text).length;
      } else if (Array.isArray(item.text)) {
        item.text.forEach((textPart: any) => {
          tokenCount += enc.encode(textPart || "").length;
        });
      }
    });
  }
  if (tools) {
    tools.forEach((tool: Tool) => {
      if (tool.description) {
        tokenCount += enc.encode(tool.name + tool.description).length;
      }
      if (tool.input_schema) {
        tokenCount += enc.encode(JSON.stringify(tool.input_schema)).length;
      }
    });
  }
  return tokenCount;
};

/**
 * Initialize API key manager for a provider if it has multiple keys
 */
function initializeProviderApiKeyManager(provider: any) {
  if (provider.api_keys && Array.isArray(provider.api_keys) && provider.api_keys.length > 0) {
    // Initialize API key manager for this provider
    getApiKeyManager(provider.name, provider.api_keys);
    
    // Set the current active API key
    const currentApiKey = getCurrentApiKey(provider.name);
    if (currentApiKey) {
      provider.api_key = currentApiKey;
    }
  }
}

/**
 * Get all API keys for a provider (backward compatibility)
 */
function getProviderApiKeys(provider: any): string[] {
  if (provider.api_keys && Array.isArray(provider.api_keys) && provider.api_keys.length > 0) {
    return provider.api_keys;
  }
  
  // Backward compatibility: if only api_key is provided, use it as single key
  if (provider.api_key) {
    return [provider.api_key];
  }
  
  return [];
}

const getUseModel = async (req: any, tokenCount: number, config: any) => {
  // 使用动态Router配置
  const routerConfig = getRouterConfig(config);
  
  if (req.body.model.includes(",")) {
    const [provider, model] = req.body.model.split(",");
    const finalProvider = config.Providers.find(
      (p: any) => p.name.toLowerCase() === provider
    );
    const finalModel = finalProvider?.models?.find(
      (m: any) => m.toLowerCase() === model
    );
    if (finalProvider && finalModel) {
      // Initialize API key manager for this provider
      initializeProviderApiKeyManager(finalProvider);
      return `${finalProvider.name},${finalModel}`;
    }
    return req.body.model;
  }
  // if tokenCount is greater than the configured threshold, use the long context model
  const longContextThreshold = routerConfig.longContextThreshold || 60000;
  if (tokenCount > longContextThreshold && routerConfig.longContext) {
    log(
      "Using long context model due to token count:",
      tokenCount,
      "threshold:",
      longContextThreshold
    );
    return routerConfig.longContext;
  }
  if (
    req.body?.system?.length > 1 &&
    req.body?.system[1]?.text?.startsWith("<CCR-SUBAGENT-MODEL>")
  ) {
    const model = req.body?.system[1].text.match(
      /<CCR-SUBAGENT-MODEL>(.*?)<\/CCR-SUBAGENT-MODEL>/s
    );
    if (model) {
      req.body.system[1].text = req.body.system[1].text.replace(
        `<CCR-SUBAGENT-MODEL>${model[1]}</CCR-SUBAGENT-MODEL>`,
        ""
      );
      return model[1];
    }
  }
  // If the model is claude-3-5-haiku, use the background model
  if (
    req.body.model?.startsWith("claude-3-5-haiku") &&
    routerConfig.background
  ) {
    log("Using background model for ", req.body.model);
    return routerConfig.background;
  }
  // if exits thinking, use the think model
  if (req.body.thinking && routerConfig.think) {
    log("Using think model for ", req.body.thinking);
    return routerConfig.think;
  }
  if (
    Array.isArray(req.body.tools) &&
    req.body.tools.some((tool: any) => tool.type?.startsWith("web_search")) &&
    routerConfig.webSearch
  ) {
    return routerConfig.webSearch;
  }
  return routerConfig.default;
};

/**
 * Initialize API key managers for all providers in config
 */
function initializeAllProviders(config: any) {
  if (config.Providers && Array.isArray(config.Providers)) {
    config.Providers.forEach((provider: any) => {
      initializeProviderApiKeyManager(provider);
    });
  }
}

/**
 * Get provider by name from config
 */
function getProviderByName(config: any, providerName: string): any {
  return config.Providers?.find((p: any) => p.name.toLowerCase() === providerName.toLowerCase());
}

export const router = async (req: any, _res: any, config: any) => {
  const { messages, system = [], tools }: MessageCreateParamsBase = req.body;
  try {
    // Initialize all API key managers
    initializeAllProviders(config);
    
    const tokenCount = calculateTokenCount(
      messages as MessageParam[],
      system,
      tools as Tool[]
    );

    let model;
    if (config.CUSTOM_ROUTER_PATH) {
      try {
        const customRouter = require(config.CUSTOM_ROUTER_PATH);
        req.tokenCount = tokenCount; // Pass token count to custom router
        model = await customRouter(req, config);
      } catch (e: any) {
        log("failed to load custom router", e.message);
      }
    }
    if (!model) {
      model = await getUseModel(req, tokenCount, config);
    }
    
    // Initialize API key manager for the selected provider
    if (model && model.includes(",")) {
      const [providerName] = model.split(",");
      const provider = getProviderByName(config, providerName);
      if (provider) {
        initializeProviderApiKeyManager(provider);
      }
    }
    
    req.body.model = model;
  } catch (error: any) {
    log("Error in router middleware:", error.message);
    req.body.model = config.Router!.default;
  }
  return;
};

// Export functions for API key management to be used by other modules
export {
  getCurrentApiKey,
  recordSuccess,
  recordFailure,
  initializeProviderApiKeyManager,
  getProviderByName,
};
