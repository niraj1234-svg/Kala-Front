import os
import time
import json
import base64
import urllib.request
import subprocess
from PIL import Image

ARTIFACT_DIR = r"C:\Users\91766\.gemini\antigravity\brain\d36d000a-422f-42f4-9479-0d1025c8fb31"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TEMP_DIR = os.path.join(ARTIFACT_DIR, "scratch_frames")
os.makedirs(TEMP_DIR, exist_ok=True)

# We will use Node + CDP to capture the frames accurately, then Pillow to compile the GIF!
print("Motion recorder initialized.")
