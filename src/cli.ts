#!/usr/bin/env node
import { run } from "./index";
import { showStatus } from "./utils/status";
import { executeCodeCommand } from "./utils/codeCommand";
import {
  cleanupPidFile,
  isServiceRunning,
  getServiceInfo,
} from "./utils/processCheck";
import { version } from "../package.json";
import { spawn, exec } from "child_process";
import { PID_FILE, REFERENCE_COUNT_FILE } from "./constants";
import fs, { existsSync, readFileSync } from "fs";
import { join } from "path";
import { 
  getAvailableRouters, 
  getCurrentRouter, 
  setCurrentRouter, 
  isValidRouterName, 
  getRouterState 
} from "./utils/routerManager";
import { initConfig } from "./utils";

const command = process.argv[2];

const HELP_TEXT = `
Usage: ccr [command]

Commands:
  start         Start server (foreground)
  start -d      Start server in background (daemon)
  daemon        Start server in background (daemon)
  stop          Stop server
  restart       Restart server
  status        Show server status
  code          Execute claude command
  ui            Open the web UI in browser
  list          List all available router configurations
  switch        Switch to a different router configuration
  -v, version   Show version information
  -h, help      Show help information

Example:
  ccr start
  ccr start -d
  ccr daemon
  ccr code "Write a Hello World"
  ccr ui
  ccr list
  ccr switch Router-dev
`;

async function waitForService(
  timeout = 10000,
  initialDelay = 1000
): Promise<boolean> {
  // Wait for an initial period to let the service initialize
  await new Promise((resolve) => setTimeout(resolve, initialDelay));

  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    if (isServiceRunning()) {
      // Wait for an additional short period to ensure service is fully ready
      await new Promise((resolve) => setTimeout(resolve, 500));
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function startService(detached: boolean = false) {
  // Check if service is already running
  if (isServiceRunning()) {
    console.log("✅ 服务已在后台运行中");
    return;
  }

  if (detached) {
    // Start in background (daemon mode)
    console.log("正在后台启动 claude code router 服务...");
    const cliPath = join(__dirname, "cli.js");
    const startProcess = spawn("node", [cliPath, "start"], {
      detached: true,
      stdio: "ignore",
    });

    startProcess.on("error", (error) => {
      console.error("启动服务失败:", error.message);
      process.exit(1);
    });

    startProcess.unref();

    if (await waitForService()) {
      console.log("✅ 服务已成功在后台启动");
    } else {
      console.error("❌ 服务启动超时，请手动运行 `ccr start` 启动服务");
      process.exit(1);
    }
  } else {
    // Start in foreground
    run();
  }
}

async function main() {
  const isDaemon = process.argv[3] === "-d";
  
  switch (command) {
    case "start":
      await startService(isDaemon);
      break;
    case "daemon":
      await startService(true);
      break;
    case "stop":
      try {
        const pid = parseInt(readFileSync(PID_FILE, "utf-8"));
        process.kill(pid);
        cleanupPidFile();
        if (existsSync(REFERENCE_COUNT_FILE)) {
          try {
            fs.unlinkSync(REFERENCE_COUNT_FILE);
          } catch (e) {
            // Ignore cleanup errors
          }
        }
        console.log(
          "claude code router service has been successfully stopped."
        );
      } catch (e) {
        console.log(
          "Failed to stop the service. It may have already been stopped."
        );
        cleanupPidFile();
      }
      break;
    case "status":
      await showStatus();
      break;
    case "code":
      if (!isServiceRunning()) {
        console.log("Service not running, starting service...");
        const cliPath = join(__dirname, "cli.js");
        const startProcess = spawn("node", [cliPath, "start"], {
          detached: true,
          stdio: "ignore",
        });

        // let errorMessage = "";
        // startProcess.stderr?.on("data", (data) => {
        //   errorMessage += data.toString();
        // });

        startProcess.on("error", (error) => {
          console.error("Failed to start service:", error.message);
          process.exit(1);
        });

        // startProcess.on("close", (code) => {
        //   if (code !== 0 && errorMessage) {
        //     console.error("Failed to start service:", errorMessage.trim());
        //     process.exit(1);
        //   }
        // });

        startProcess.unref();

        if (await waitForService()) {
          // Join all code arguments into a single string to preserve spaces within quotes
          const codeArgs = process.argv.slice(3);
          executeCodeCommand(codeArgs);
        } else {
          console.error(
            "Service startup timeout, please manually run `ccr start` to start the service"
          );
          process.exit(1);
        }
      } else {
        // Join all code arguments into a single string to preserve spaces within quotes
        const codeArgs = process.argv.slice(3);
        executeCodeCommand(codeArgs);
      }
      break;
    case "ui":
      // Check if service is running
      if (!isServiceRunning()) {
        console.log("Service not running, starting service...");
        const cliPath = join(__dirname, "cli.js");
        const startProcess = spawn("node", [cliPath, "start"], {
          detached: true,
          stdio: "ignore",
        });

        startProcess.on("error", (error) => {
          console.error("Failed to start service:", error.message);
          process.exit(1);
        });

        startProcess.unref();

        if (!(await waitForService())) {
          // If service startup fails, try to start with default config
          console.log(
            "Service startup timeout, trying to start with default configuration..."
          );
          const {
            initDir,
            writeConfigFile,
            backupConfigFile,
          } = require("./utils");

          try {
            // Initialize directories
            await initDir();

            // Backup existing config file if it exists
            const backupPath = await backupConfigFile();
            if (backupPath) {
              console.log(
                `Backed up existing configuration file to ${backupPath}`
              );
            }

            // Create a minimal default config file
            await writeConfigFile({
              PORT: 3456,
              Providers: [],
              Router: {},
            });
            console.log(
              "Created minimal default configuration file at ~/.claude-code-router/config.json"
            );
            console.log(
              "Please edit this file with your actual configuration."
            );

            // Try starting the service again
            const restartProcess = spawn("node", [cliPath, "start"], {
              detached: true,
              stdio: "ignore",
            });

            restartProcess.on("error", (error) => {
              console.error(
                "Failed to start service with default config:",
                error.message
              );
              process.exit(1);
            });

            restartProcess.unref();

            if (!(await waitForService(15000))) {
              // Wait a bit longer for the first start
              console.error(
                "Service startup still failing. Please manually run `ccr start` to start the service and check the logs."
              );
              process.exit(1);
            }
          } catch (error: any) {
            console.error(
              "Failed to create default configuration:",
              error.message
            );
            process.exit(1);
          }
        }
      }

      // Get service info and open UI
      const serviceInfo = await getServiceInfo();
      
      // Generate temporary API key based on system UUID
      let tempApiKey = "";
      try {
        const { getTempAPIKey } = require("./utils");
        tempApiKey = await getTempAPIKey();
      } catch (error: any) {
        console.warn("Warning: Failed to generate temporary API key:", error.message);
        console.warn("Continuing without temporary API key...");
      }
      
      // Add temporary API key as URL parameter if successfully generated
      const uiUrl = tempApiKey 
        ? `${serviceInfo.endpoint}/ui/?tempApiKey=${tempApiKey}`
        : `${serviceInfo.endpoint}/ui/`;
      
      console.log(`Opening UI at ${uiUrl}`);

      // Open URL in browser based on platform
      const platform = process.platform;
      let openCommand = "";

      if (platform === "win32") {
        // Windows
        openCommand = `start ${uiUrl}`;
      } else if (platform === "darwin") {
        // macOS
        openCommand = `open ${uiUrl}`;
      } else if (platform === "linux") {
        // Linux
        openCommand = `xdg-open ${uiUrl}`;
      } else {
        console.error("Unsupported platform for opening browser");
        process.exit(1);
      }

      exec(openCommand, (error) => {
        if (error) {
          console.error("Failed to open browser:", error.message);
          process.exit(1);
        }
      });
      break;
    case "-v":
    case "version":
      console.log(`claude-code-router version: ${version}`);
      break;
    case "restart":
      // Stop the service if it's running
      try {
        const pid = parseInt(readFileSync(PID_FILE, "utf-8"));
        process.kill(pid);
        cleanupPidFile();
        if (existsSync(REFERENCE_COUNT_FILE)) {
          try {
            fs.unlinkSync(REFERENCE_COUNT_FILE);
          } catch (e) {
            // Ignore cleanup errors
          }
        }
        console.log("claude code router service has been stopped.");
      } catch (e) {
        console.log("Service was not running or failed to stop.");
        cleanupPidFile();
      }

      // Start the service again in the background
      console.log("Starting claude code router service...");
      const cliPath = join(__dirname, "cli.js");
      const startProcess = spawn("node", [cliPath, "start"], {
        detached: true,
        stdio: "ignore",
      });

      startProcess.on("error", (error) => {
        console.error("Failed to start service:", error);
        process.exit(1);
      });

      startProcess.unref();
      console.log("✅ Service started successfully in the background.");
      break;
    case "list":
      try {
        const config = await initConfig();
        const availableRouters = getAvailableRouters(config);
        const currentRouter = getCurrentRouter();
        const routerState = getRouterState();
        
        console.log("🔧 可用的Router配置:");
        console.log("");
        
        availableRouters.forEach(routerName => {
          const isCurrent = routerName === currentRouter;
          const routerConfig = config[routerName];
          const status = isCurrent ? "✅ 当前" : "  ";
          
          console.log(`${status} ${routerName}`);
          if (routerConfig) {
            console.log(`    默认模型: ${routerConfig.default || "未设置"}`);
            console.log(`    后台模型: ${routerConfig.background || "未设置"}`);
            console.log(`    思考模型: ${routerConfig.think || "未设置"}`);
            console.log(`    长上下文模型: ${routerConfig.longContext || "未设置"}`);
            console.log(`    长上下文阈值: ${routerConfig.longContextThreshold || 60000}`);
            console.log(`    搜索模型: ${routerConfig.webSearch || "未设置"}`);
          }
          console.log("");
        });
        
        if (routerState) {
          const switchTime = new Date(routerState.lastSwitchTime).toLocaleString();
          console.log(`⏰ 上次切换时间: ${switchTime}`);
        }
      } catch (error: any) {
        console.error("❌ 获取Router配置失败:", error.message);
        process.exit(1);
      }
      break;
    case "switch":
      const routerName = process.argv[3];
      if (!routerName) {
        console.error("❌ 请指定要切换的Router名称");
        console.log("使用 'ccr list' 查看可用的Router配置");
        process.exit(1);
      }
      
      try {
        const config = await initConfig();
        
        if (!isValidRouterName(config, routerName)) {
          console.error(`❌ Router "${routerName}" 不存在`);
          console.log("使用 'ccr list' 查看可用的Router配置");
          process.exit(1);
        }
        
        if (setCurrentRouter(routerName)) {
          console.log(`✅ 已成功切换到Router: ${routerName}`);
          
          // 显示切换后的配置信息
          const routerConfig = config[routerName];
          if (routerConfig) {
            console.log("");
            console.log("🔧 新的Router配置:");
            console.log(`  默认模型: ${routerConfig.default || "未设置"}`);
            console.log(`  后台模型: ${routerConfig.background || "未设置"}`);
            console.log(`  思考模型: ${routerConfig.think || "未设置"}`);
            console.log(`  长上下文模型: ${routerConfig.longContext || "未设置"}`);
            console.log(`  搜索模型: ${routerConfig.webSearch || "未设置"}`);
          }
          
          console.log("");
          console.log("💡 提示: Router切换立即生效，无需重启服务");
        } else {
          console.error(`❌ 切换到Router "${routerName}" 失败`);
          process.exit(1);
        }
      } catch (error: any) {
        console.error("❌ 切换Router失败:", error.message);
        process.exit(1);
      }
      break;
    case "-h":
    case "help":
      console.log(HELP_TEXT);
      break;
    default:
      console.log(HELP_TEXT);
      process.exit(1);
  }
}

main().catch(console.error);
