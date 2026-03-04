"""
Bundle Python OCR dependencies for Electron app
Creates a portable Python environment with required packages
"""

import subprocess
import sys
import os
import shutil
from pathlib import Path

# Paths
ROOT_DIR = Path(__file__).parent.parent
BUILD_RESOURCES = ROOT_DIR / 'build-resources' / 'python-ocr'
DIST_PYTHON = ROOT_DIR / 'dist-electron' / 'python-ocr'

# Required packages
PACKAGES = [
    'pytesseract',
    'pillow',
    'opencv-python-headless',  # Headless version for server/electron
    'pandas',
    'numpy',
]

def run_command(cmd, cwd=None):
    """Run shell command and print output"""
    print(f"🔧 Running: {' '.join(cmd)}")
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if result.stdout:
        print(result.stdout)
    if result.returncode != 0 and result.stderr:
        print(f"❌ Error: {result.stderr}")
    return result.returncode == 0

def bundle_python_deps():
    """Bundle Python dependencies for OCR"""
    print("🐍 Bundling Python OCR dependencies...")
    
    # Create directories
    BUILD_RESOURCES.mkdir(parents=True, exist_ok=True)
    DIST_PYTHON.mkdir(parents=True, exist_ok=True)
    
    # Get Python executable path
    python_exe = sys.executable
    print(f"✓ Using Python: {python_exe}")
    
    # Create requirements file
    requirements_file = BUILD_RESOURCES / 'requirements.txt'
    with open(requirements_file, 'w') as f:
        for pkg in PACKAGES:
            f.write(f"{pkg}\n")
    print(f"✓ Created requirements.txt")
    
    # Install packages to target directory
    print("\n📦 Installing packages...")
    
    # Use pip install with target directory
    pip_cmd = [
        sys.executable, '-m', 'pip', 'install',
        '--target', str(BUILD_RESOURCES / 'site-packages'),
        '--upgrade',
        '--no-cache-dir',
        '--only-binary', ':all:',  # Prefer binary wheels for portability
    ] + PACKAGES
    
    if not run_command(pip_cmd):
        print("❌ Failed to install packages")
        return False
    
    print("✓ Packages installed to build-resources/")
    
    # Copy to dist-electron
    print("\n📦 Copying to dist-electron...")
    if DIST_PYTHON.exists():
        shutil.rmtree(DIST_PYTHON)
    shutil.copytree(BUILD_RESOURCES / 'site-packages', DIST_PYTHON / 'site-packages')
    
    # Create launcher script
    create_launcher_script(BUILD_RESOURCES)
    create_launcher_script(DIST_PYTHON)
    
    print("✓ Python dependencies bundled successfully!")
    return True

def create_launcher_script(target_dir):
    """Create a Python launcher script for OCR"""
    launcher = target_dir / 'ocr_runner.py'
    
    script_content = '''"""
OCR Runner - Execute OCR code with bundled dependencies
"""
import sys
import os
import json

# Add site-packages to path
script_dir = os.path.dirname(os.path.abspath(__file__))
site_packages = os.path.join(script_dir, 'site-packages')
if os.path.exists(site_packages):
    sys.path.insert(0, site_packages)

def run_ocr_code(python_code):
    """Execute Python OCR code"""
    try:
        # Import required modules
        import pytesseract
        from PIL import Image
        import cv2
        import numpy as np
        
        # Execute the provided code
        exec_globals = {
            'pytesseract': pytesseract,
            'Image': Image,
            'cv2': cv2,
            'np': np,
            'json': json,
        }
        
        exec(python_code, exec_globals)
        
    except ImportError as e:
        error_result = {
            "success": False,
            "error": f"Missing library: {str(e)}",
            "installation": f"pip install {' '.join(sys.argv[1:])}"
        }
        print(json.dumps(error_result))
    except Exception as e:
        error_result = {
            "success": False,
            "error": str(e)
        }
        print(json.dumps(error_result))

if __name__ == '__main__':
    if len(sys.argv) > 1:
        # Read code from argument or stdin
        if sys.argv[1] == '@stdin':
            code = sys.stdin.read()
        else:
            code = sys.argv[1]
        run_ocr_code(code)
'''
    
    with open(launcher, 'w') as f:
        f.write(script_content)
    
    print(f"  ✓ Created ocr_runner.py")

if __name__ == '__main__':
    success = bundle_python_deps()
    sys.exit(0 if success else 1)
