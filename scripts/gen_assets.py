#!/usr/bin/env python3
"""Generate Android adaptive icon, splash, and mipmap PNGs from the source icon."""
import os
from PIL import Image, ImageDraw, ImageFilter

SRC = "/Users/adityabhimrajka/.cursor/projects/Volumes-MasterX-Solutions-Networks-Social-Networks-MXInstagram/assets/Black_and_Orange_Modern_Photography_Logo-492b7181-9333-424b-b3c2-109219e5ff7e.png"
RES = "/Volumes/MasterX/Solutions/Networks/Social Networks/MXInstagram/MXInstagram Web/Connect & Create/android/app/src/main/res"

os.makedirs(RES, exist_ok=True)

img = Image.open(SRC).convert("RGBA")
W, H = img.size
print(f"Source: {W}x{H}")

# Standard launcher icon sizes (Android mipmap densities)
mipmap_sizes = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
for folder, size in mipmap_sizes.items():
    out_dir = os.path.join(RES, folder)
    os.makedirs(out_dir, exist_ok=True)
    out = img.resize((size, size), Image.LANCZOS)
    out.save(os.path.join(out_dir, "ic_launcher.png"), "PNG")
    out.save(os.path.join(out_dir, "ic_launcher_round.png"), "PNG")
    out.save(os.path.join(out_dir, "ic_launcher_foreground.png"), "PNG")
    print(f"  {folder}: {size}x{size}")

# Adaptive icon foreground (must be 108dp, with 72dp safe inner circle; full size 432x432 for xxxhdpi)
fg_size = 432
fg = img.resize((fg_size, fg_size), Image.LANCZOS)
for folder in mipmap_sizes.keys():
    out_dir = os.path.join(RES, folder)
    out = fg.resize((int(fg_size * int(folder.split("-")[-1].rstrip("dpi") or "1") / 192),) * 2 if False else (fg_size, fg_size), Image.LANCZOS)
    out.save(os.path.join(out_dir, "ic_launcher_foreground.png"), "PNG")

# Adaptive icon background — solid #0F1111
bg = Image.new("RGBA", (fg_size, fg_size), (15, 17, 17, 255))
for folder, size in mipmap_sizes.items():
    out_dir = os.path.join(RES, folder)
    target_size = size * 3  # 108dp = 3x base size
    out = Image.new("RGBA", (target_size, target_size), (15, 17, 17, 255))
    out.save(os.path.join(out_dir, "ic_launcher_background.png"), "PNG")

print("OK")