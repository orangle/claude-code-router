import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import { log } from "./log";

const ROUTER_STATE_FILE = join(homedir(), ".claude-code-router", "router-state.json");

interface RouterState {
  currentRouter: string;
  lastSwitchTime: number;
}

/**
 * 获取当前活跃的Router名称
 */
export function getCurrentRouter(): string {
  try {
    if (existsSync(ROUTER_STATE_FILE)) {
      const state: RouterState = JSON.parse(readFileSync(ROUTER_STATE_FILE, "utf-8"));
      return state.currentRouter || "Router";
    }
  } catch (error: any) {
    log("获取当前Router状态失败:", error.message);
  }
  return "Router"; // 默认使用原始的Router配置
}

/**
 * 设置当前活跃的Router
 */
export function setCurrentRouter(routerName: string): boolean {
  try {
    const state: RouterState = {
      currentRouter: routerName,
      lastSwitchTime: Date.now()
    };
    writeFileSync(ROUTER_STATE_FILE, JSON.stringify(state, null, 2));
    log(`已切换到Router: ${routerName}`);
    return true;
  } catch (error: any) {
    log("设置当前Router失败:", error.message);
    return false;
  }
}

/**
 * 从配置中获取所有可用的Router
 */
export function getAvailableRouters(config: any): string[] {
  const routers: string[] = [];
  
  // 查找所有Router相关配置，包括Router、Router-xxx、Router1、Router2等
  Object.keys(config).forEach(key => {
    if (key === "Router" || /^Router[-\d]/.test(key)) {
      routers.push(key);
    }
  });
  
  return routers.sort(); // 排序便于显示
}

/**
 * 获取指定Router的配置
 */
export function getRouterConfig(config: any, routerName?: string): any {
  const targetRouter = routerName || getCurrentRouter();
  
  if (config[targetRouter]) {
    return config[targetRouter];
  }
  
  // 如果指定的Router不存在，回退到默认Router
  if (config.Router) {
    log(`Router "${targetRouter}" 不存在，使用默认Router`);
    return config.Router;
  }
  
  throw new Error(`未找到Router配置: ${targetRouter}`);
}

/**
 * 验证Router名称是否有效
 */
export function isValidRouterName(config: any, routerName: string): boolean {
  return getAvailableRouters(config).includes(routerName);
}

/**
 * 获取Router状态信息
 */
export function getRouterState(): RouterState | null {
  try {
    if (existsSync(ROUTER_STATE_FILE)) {
      return JSON.parse(readFileSync(ROUTER_STATE_FILE, "utf-8"));
    }
  } catch (error: any) {
    log("获取Router状态失败:", error.message);
  }
  return null;
}