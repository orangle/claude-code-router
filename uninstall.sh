#!/bin/bash
# Claude Code Router 卸载脚本

INSTALL_DIR="/usr/local/bin"
CCR_SCRIPT="$INSTALL_DIR/ccr"

if [ -f "$CCR_SCRIPT" ]; then
    rm -f "$CCR_SCRIPT"
    echo "✅ 已删除 $CCR_SCRIPT"
else
    echo "⚠️  ccr命令不存在于 $INSTALL_DIR"
fi

echo "📝 注意: 如果修改了PATH配置，请手动从shell配置文件中删除相关行"
echo "🗂️  配置目录 ~/.claude-code-router 保持不变"
