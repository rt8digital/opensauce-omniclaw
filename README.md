# <div align="center">🦀 OpenSauce: Omniclaw 🛡️</div>

<div align="center">
  <h3>Powered by Rotate Group (Pty) Ltd</h3>
  <p><strong>The Sovereign AI Desktop OS & Professional Automation Suite</strong></p>

  [![License: MIT](https://img.shields.io/badge/License-MIT-001F3F.svg?style=for-the-badge&logoColor=white)](https://opensource.org/licenses/MIT)
  [![Electron](https://img.shields.io/badge/Platform-Electron-001F3F.svg?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
  [![Gemini](https://img.shields.io/badge/AI-Google_Gemini-001F3F.svg?style=for-the-badge&logo=google-gemini&logoColor=white)](https://deepmind.google/technologies/gemini/)
  [![GitHub](https://img.shields.io/badge/GitHub-Repository-001F3F.svg?style=for-the-badge&logo=github&logoColor=white)](https://github.com/rt8digital/opensauce-omniclaw)
  [![Donation](https://img.shields.io/badge/Support-Donate-001F3F.svg?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/a7rium)
</div>

---

<div align="center" style="background-color: #001F3F; padding: 40px; border-radius: 12px; color: white; margin-bottom: 30px;">
  <h2 style="color: #64FFDA;">Autonomous. Local. Professional.</h2>
  <p style="font-size: 1.1em; max-width: 900px; margin: 0 auto; line-height: 1.6;">
    <b>OpenSauce: Omniclaw</b> is a unified agentic platform that transforms your local machine into a high-utility AI hub. It bridges the gap between LLM reasoning and system-level execution, allowing agents to browse the web, control your PC, and automate complex professional workflows while keeping your data strictly within your control.
  </p>
</div>

## � Exclusive Modules

### �️ High-Fidelity Computer Use
Omniclaw grants AI agents the ability to operate your computer just like you do.
- **Visual Perception**: Real-time screen capture and analysis.
- **Native Interaction**: Precise mouse movement, keyboard strokes, and window management.
- **Workflow Automation**: Automate repetitive tasks across any desktop application.

### 🏛️ Legal-Tech Intelligence
Specialized suite for legal professionals:
- **Statutory Analysis**: Research across massive case law databases and regulations.
- **Contract Redlining**: Smart versioning and redline generation for legal agreements.
- **Document Discovery**: Parse, index, and analyze huge volumes of PDFs and documents.

### 📲 Production WhatsApp Gateway
A secure, production-ready gateway that allows you to interact with your agents over WhatsApp.
- **Remote Commands**: Control your machine or request a task from any mobile device.
- **Autonomous Responses**: Have the agent monitor and respond to clients or group messages.
- **Media Support**: Send and receive images or documents for the agent to process on the fly.

### 🌐 Web & Scraper Suite
Powerful tools for the modern web:
- **Headless Browsing**: Execute complex interactions like clicks, types, and form submissions.
- **Python Scraper Engine**: Dynamic scraping with data extraction using Python.
- **Stealth Mode**: Designed to mimic human behavior to avoid detection.

---

## 🏗️ Project Structure

To help with development, here is how the repository is organized:

| Directory | Purpose |
|-----------|---------|
| `electron/` | Main process logic, system-level bridges, and preload scripts. |
| `src/` | The React (Vite) frontend and core agent service logic. |
| `src/services/skills/` | The "Brain" of the operation where tool handlers are defined. |
| `build-resources/` | Bundling and automation scripts for dependencies (OCR/Python). |
| `resources/` | Static assets and configuration templates. |

---

## ⚙️ Development Setup

### 1. Requirements
- **Node.js**: v18 or later is recommended.
- **Python**: v3.10+ (required for the scraper and automation engines).
- **Tesseract OCR**: For vision-based tasks (setup script included).

### 2. Installation
```bash
# Clone the repo
git clone https://github.com/rt8digital/opensauce-omniclaw.git
cd v1

# Install project dependencies
npm install

# Setup native dependencies (OCR, Python environments)
npm run bundle-deps
```

### 3. Environment Config
Rename `.env.example` to `.env` (or `.env.local`) and add your keys:
```env
GEMINI_API_KEY=your_key_here
# Optional for advanced modules
WHATSAPP_PHONE=your_number
```

### 4. Run Development Server
```bash
# Launches both Vite and Electron simultaneously
npm run electron:dev
```

---

## 🎨 Design Philosophy
Omniclaw utilizes a **Deep Navy & Emerald** aesthetic (Glassmorphism), focusing on high-contrast readability and a premium "command center" feel.

---

## 🛠️ Credits & Sponsorship

**Rotate Group (Pty) Ltd**
Created by:
- **Ilyas Shamoon** ([@rt8digital](https://github.com/rt8digital))
- **John Quintin Bruce**

### Support Us
We are building the future of open-source agentic computing. Your support keeps us going:
- ☕ **[Buy us a coffee / Donate via PayPal](https://paypal.me/a7rium)**
- 📧 **Contact**: [info@rt8.co.za](mailto:info@rt8.co.za)

---

<div align="center">
  <p>&copy; 2026 Rotate Group (Pty) Ltd. Released under the MIT License.</p>
</div>
