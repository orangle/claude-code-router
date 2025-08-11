#!/bin/bash

# Claude Code Router 本地安装脚本
# 将ccr命令安装到系统PATH中，支持全局访问

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 打印带颜色的消息
print_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 检查Node.js环境
check_nodejs() {
    if ! command -v node &> /dev/null; then
        print_error "Node.js未安装，请先安装Node.js (建议版本 >= 16)"
        exit 1
    fi
    
    NODE_VERSION=$(node --version | sed 's/v//')
    print_info "检测到Node.js版本: $NODE_VERSION"
}

# 检查npm环境
check_npm() {
    if ! command -v npm &> /dev/null; then
        print_error "npm未安装，请先安装npm"
        exit 1
    fi
    
    NPM_VERSION=$(npm --version)
    print_info "检测到npm版本: $NPM_VERSION"
}

# 获取当前脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR"

print_info "项目目录: $PROJECT_DIR"

# 检查dist目录和cli.js文件是否存在
check_build() {
    if [ ! -d "$PROJECT_DIR/dist" ] || [ ! -f "$PROJECT_DIR/dist/cli.js" ]; then
        print_warning "未找到构建文件，开始构建项目..."
        cd "$PROJECT_DIR"
        
        # 安装依赖
        print_info "安装项目依赖..."
        npm install
        
        # 构建项目
        print_info "构建项目..."
        npm run build
        
        if [ ! -f "$PROJECT_DIR/dist/cli.js" ]; then
            print_error "构建失败，未找到dist/cli.js文件"
            exit 1
        fi
        
        print_success "项目构建完成"
    else
        print_success "找到构建文件: $PROJECT_DIR/dist/cli.js"
    fi
}

# 确定安装目录
determine_install_dir() {
    # 检查不同的可能安装目录
    if [ -d "/usr/local/bin" ] && [ -w "/usr/local/bin" ]; then
        INSTALL_DIR="/usr/local/bin"
    elif [ -d "$HOME/.local/bin" ]; then
        INSTALL_DIR="$HOME/.local/bin"
        # 确保~/.local/bin在PATH中
        if [[ ":$PATH:" != *":$HOME/.local/bin:"* ]]; then
            print_warning "~/.local/bin不在PATH中，将添加到shell配置文件"
            add_to_path "$HOME/.local/bin"
        fi
    elif [ -d "$HOME/bin" ]; then
        INSTALL_DIR="$HOME/bin"
        # 确保~/bin在PATH中
        if [[ ":$PATH:" != *":$HOME/bin:"* ]]; then
            print_warning "~/bin不在PATH中，将添加到shell配置文件"
            add_to_path "$HOME/bin"
        fi
    else
        # 创建~/.local/bin目录
        mkdir -p "$HOME/.local/bin"
        INSTALL_DIR="$HOME/.local/bin"
        print_info "创建目录: $INSTALL_DIR"
        add_to_path "$HOME/.local/bin"
    fi
    
    print_info "安装目录: $INSTALL_DIR"
}

# 添加目录到PATH
add_to_path() {
    local dir_to_add="$1"
    local shell_rc=""
    
    # 检测当前shell并确定配置文件
    if [ -n "$ZSH_VERSION" ]; then
        shell_rc="$HOME/.zshrc"
    elif [ -n "$BASH_VERSION" ]; then
        if [ -f "$HOME/.bashrc" ]; then
            shell_rc="$HOME/.bashrc"
        elif [ -f "$HOME/.bash_profile" ]; then
            shell_rc="$HOME/.bash_profile"
        fi
    fi
    
    # 如果没有找到配置文件，尝试检测默认shell
    if [ -z "$shell_rc" ]; then
        case "$SHELL" in
            */zsh)
                shell_rc="$HOME/.zshrc"
                ;;
            */bash)
                if [ -f "$HOME/.bashrc" ]; then
                    shell_rc="$HOME/.bashrc"
                elif [ -f "$HOME/.bash_profile" ]; then
                    shell_rc="$HOME/.bash_profile"
                fi
                ;;
        esac
    fi
    
    if [ -n "$shell_rc" ]; then
        echo "export PATH=\"$dir_to_add:\$PATH\"" >> "$shell_rc"
        print_info "已添加$dir_to_add到$shell_rc"
        print_warning "请运行 'source $shell_rc' 或重新打开终端使PATH生效"
    else
        print_warning "无法自动添加到PATH，请手动添加以下行到你的shell配置文件："
        print_warning "export PATH=\"$dir_to_add:\$PATH\""
    fi
}

# 创建可执行脚本
create_executable() {
    local ccr_script="$INSTALL_DIR/ccr"
    
    cat > "$ccr_script" << EOF
#!/bin/bash
# Claude Code Router - 自动生成的启动脚本
# 项目位置: $PROJECT_DIR

# 切换到项目目录并执行CLI
cd "$PROJECT_DIR"
exec node dist/cli.js "\$@"
EOF
    
    # 添加执行权限
    chmod +x "$ccr_script"
    
    print_success "创建可执行文件: $ccr_script"
}

# 验证安装
verify_installation() {
    print_info "验证安装..."
    
    # 检查ccr命令是否可用
    if command -v ccr &> /dev/null; then
        CCR_VERSION=$(ccr version 2>/dev/null | grep "version:" | cut -d' ' -f3 || echo "unknown")
        print_success "ccr命令安装成功！版本: $CCR_VERSION"
        print_info "你现在可以在任何目录使用以下命令："
        echo "  ccr start    - 启动服务"
        echo "  ccr stop     - 停止服务"
        echo "  ccr status   - 查看状态"
        echo "  ccr list     - 列出Router配置"
        echo "  ccr switch   - 切换Router"
        echo "  ccr code     - 执行Claude命令"
        echo "  ccr ui       - 打开Web界面"
        echo "  ccr help     - 查看帮助"
    else
        print_warning "ccr命令可能需要重新加载PATH才能使用"
        print_info "请尝试以下操作之一："
        echo "1. 重新打开终端"
        echo "2. 运行: source ~/.bashrc 或 source ~/.zshrc"
        echo "3. 运行: export PATH=\"$INSTALL_DIR:\$PATH\""
    fi
}

# 创建卸载脚本
create_uninstall_script() {
    local uninstall_script="$PROJECT_DIR/uninstall.sh"
    
    cat > "$uninstall_script" << EOF
#!/bin/bash
# Claude Code Router 卸载脚本

INSTALL_DIR="$INSTALL_DIR"
CCR_SCRIPT="\$INSTALL_DIR/ccr"

if [ -f "\$CCR_SCRIPT" ]; then
    rm -f "\$CCR_SCRIPT"
    echo "✅ 已删除 \$CCR_SCRIPT"
else
    echo "⚠️  ccr命令不存在于 \$INSTALL_DIR"
fi

echo "📝 注意: 如果修改了PATH配置，请手动从shell配置文件中删除相关行"
echo "🗂️  配置目录 ~/.claude-code-router 保持不变"
EOF
    
    chmod +x "$uninstall_script"
    print_info "创建卸载脚本: $uninstall_script"
}

# 主函数
main() {
    echo "🚀 Claude Code Router 本地安装脚本"
    echo "=================================="
    echo ""
    
    # 检查环境
    check_nodejs
    check_npm
    
    # 检查构建文件
    check_build
    
    # 确定安装目录
    determine_install_dir
    
    # 创建可执行脚本
    create_executable
    
    # 创建卸载脚本
    create_uninstall_script
    
    # 验证安装
    verify_installation
    
    echo ""
    print_success "安装完成！"
    echo "📋 安装信息:"
    echo "  • 项目目录: $PROJECT_DIR"
    echo "  • 安装目录: $INSTALL_DIR"
    echo "  • 可执行文件: $INSTALL_DIR/ccr"
    echo "  • 卸载脚本: $PROJECT_DIR/uninstall.sh"
    echo ""
    print_info "开始使用: ccr help"
}

# 执行主函数
main "$@"