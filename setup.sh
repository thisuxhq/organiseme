#!/bin/bash

# organiseme setup script
# This script helps you set up the folder structure and API key for organiseme

set -e

echo "Welcome to organiseme setup!"
echo ""

# Get base directory
DEFAULT_BASE="$HOME/thisux"
read -p "Where would you like to store your organized files? [$DEFAULT_BASE]: " BASE_DIR
BASE_DIR="${BASE_DIR:-$DEFAULT_BASE}"
BASE_DIR="${BASE_DIR/#\~/$HOME}"  # Expand ~ to home directory

echo ""
echo "Creating folder structure at: $BASE_DIR"
echo ""

# Get current year for finance folders
CURRENT_YEAR=$(date +%Y)

# Create all the necessary folders
mkdir -p "$BASE_DIR/1-work/clients"
mkdir -p "$BASE_DIR/1-work/products"
mkdir -p "$BASE_DIR/1-work/studio"
mkdir -p "$BASE_DIR/2-assets/refs"
mkdir -p "$BASE_DIR/0-inbox/screenshots"
mkdir -p "$BASE_DIR/3-finance/$CURRENT_YEAR/invoices"
mkdir -p "$BASE_DIR/3-finance/$CURRENT_YEAR/expenses"
mkdir -p "$BASE_DIR/9-archive"
mkdir -p "$BASE_DIR/9-archive/trash-review"
mkdir -p "$BASE_DIR/9-archive/unclassified"

echo "✓ Created folder structure:"
echo "  - 1-work/clients"
echo "  - 1-work/products"
echo "  - 1-work/studio"
echo "  - 2-assets/refs"
echo "  - 0-inbox/screenshots"
echo "  - 3-finance/$CURRENT_YEAR/invoices"
echo "  - 3-finance/$CURRENT_YEAR/expenses"
echo "  - 9-archive"
echo "  - 9-archive/trash-review"
echo "  - 9-archive/unclassified"
echo ""

# Handle API key setup
echo "Now let's set up your Google Generative AI API key."
echo "You can get one from: https://aistudio.google.com/app/apikey"
echo ""

if [ -f .env ]; then
    echo "⚠️  .env file already exists."
    read -p "Do you want to update it? (y/n) [n]: " UPDATE_ENV
    UPDATE_ENV="${UPDATE_ENV:-n}"
    
    if [ "$UPDATE_ENV" != "y" ] && [ "$UPDATE_ENV" != "Y" ]; then
        echo "Skipping API key setup. You can manually edit .env if needed."
        exit 0
    fi
fi

read -p "Enter your Google Generative AI API key: " API_KEY

if [ -z "$API_KEY" ]; then
    echo "⚠️  No API key provided. You'll need to set GOOGLE_GENERATIVE_AI_API_KEY manually."
else
    # Create .env file
    cat > .env << EOF
# Google Generative AI API Key
# Get your key from: https://aistudio.google.com/app/apikey
GOOGLE_GENERATIVE_AI_API_KEY=$API_KEY

# Base directory for organized files (optional, defaults to ~/thisux)
# THISUX_BASE=$BASE_DIR
EOF
    
    echo ""
    echo "✓ Created .env file with your API key"
fi

# Create .env.example
cat > .env.example << 'EOF'
# Google Generative AI API Key
# Get your key from: https://aistudio.google.com/app/apikey
GOOGLE_GENERATIVE_AI_API_KEY=your-api-key-here

# Base directory for organized files (optional, defaults to ~/thisux)
# THISUX_BASE=~/thisux
EOF

echo "✓ Created .env.example template"
echo ""

# Check if THISUX_BASE needs to be set
if [ "$BASE_DIR" != "$DEFAULT_BASE" ]; then
    echo "ℹ️  Note: You've chosen a custom base directory: $BASE_DIR"
    echo "   To use it, either:"
    echo "   1. Set THISUX_BASE environment variable: export THISUX_BASE=$BASE_DIR"
    echo "   2. Or uncomment and update THISUX_BASE in your .env file"
    echo ""
fi

echo "Setup complete! 🎉"
echo ""
echo "Next steps:"
echo "1. Run 'bun install' to install dependencies"
echo "2. Run 'bun run index.ts' to organize your files"
echo ""

