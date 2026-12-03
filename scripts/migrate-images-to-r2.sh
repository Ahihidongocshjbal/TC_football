#!/usr/bin/env bash
# One-time migration: upload existing images from the local Supabase Storage
# mirror into the Cloudflare R2 bucket, keeping relative paths identical.
#
# Prerequisites: `npm i -g wrangler` and `wrangler login` already done.
#
# Usage: ./migrate-images-to-r2.sh /path/to/season-media

set -euo pipefail

SOURCE_DIR="${1:-$HOME/Database/storage/season-media}"
BUCKET="season-bucket"

if [ ! -d "$SOURCE_DIR" ]; then
  echo "Source directory not found: $SOURCE_DIR" >&2
  exit 1
fi

count=0
find "$SOURCE_DIR" -type f ! -name ".DS_Store" | while IFS= read -r file; do
  rel_path="${file#"$SOURCE_DIR"/}"
  echo "Uploading $rel_path"
  wrangler r2 object put "$BUCKET/$rel_path" --file "$file" --remote
  count=$((count + 1))
done

echo "Done."
