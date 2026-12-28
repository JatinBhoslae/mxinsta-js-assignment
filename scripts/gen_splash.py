#!/usr/bin/env python3
"""Generate splash.png for all drawable-port-* / drawable-land-* densities."""
import os
from PIL import Image, ImageDraw

SRC = "/Users/adityabhimrajka/.cursor/projects/Volumes-MasterX-Solutions-Networks-Social-Networks-MXInstagram/assets/Black_and_Orange_Modern_Photography_Logo-492b7181-9333-424b-b3c2-109219e5ff7e.png"
RES = "/Volumes/MasterX/Solutions/Networks/Social Networks/MXInstagram/MXInstagram Web/Connect & Create/android/app/src/main/res"

# Sizes match Capacitor's defaults
sizes = {
    "mdpi": 320,
    "hdpi": 480,
    "xhdpi": 720,
    "xxhdpi": 960,
    "xxxhdpi": 1280,
}

bg_color = (15, 17, 17, 255)
icon = Image.open(SRC).convert("RGBA")

for density, size in sizes.items():
    # Portrait splash
    port_dir = os.path.join(RES, f"drawable-port-{density}")
    os.makedirs(port_dir, exist_ok=True)
    splash = Image.new("RGBA", (size, int(size * 16 / 9)), bg_color)
    icon_w = int(size * 0.4)
    icon_h = int(icon_w * icon.height / icon.width)
    icon_resized = icon.resize((icon_w, icon_h), Image.LANCZOS)
    x = (size - icon_w) // 2
    y = (splash.height - icon_h) // 2
    splash.paste(icon_resized, (x, y), icon_resized)
    splash.save(os.path.join(port_dir, "splash.png"), "PNG")

    # Landscape splash
    land_dir = os.path.join(RES, f"drawable-land-{density}")
    os.makedirs(land_dir, exist_ok=True)
    splash_l = Image.new("RGBA", (int(size * 16 / 9), size), bg_color)
    icon_w_l = int(size * 0.3)
    icon_h_l = int(icon_w_l * icon.height / icon.width)
    icon_resized_l = icon.resize((icon_w_l, icon_h_l), Image.LANCZOS)
    x_l = (splash_l.width - icon_w_l) // 2
    y_l = (size - icon_h_l) // 2
    splash_l.paste(icon_resized_l, (x_l, y_l), icon_resized_l)
    splash_l.save(os.path.join(land_dir, "splash.png"), "PNG")

print("Splash PNGs generated")