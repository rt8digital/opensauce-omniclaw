import { GoogleGenAI, Modality, LiveServerMessage } from "@google/genai";

export class LiveService {
  private ai: GoogleGenAI;
  private session: any = null;
  private audioContext: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private isConnected = false;

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey });
  }

  private audioQueue: string[] = [];
  private isPlaying = false;

  async connect(callbacks: {
    onMessage: (text: string) => void;
    onAudio: (data: string) => void;
    onInterrupted: () => void;
    onError: (err: any) => void;
  }) {
    if (this.isConnected) return;

    this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

    try {
      this.session = await this.ai.live.connect({
        model: "gemini-2.5-flash-native-audio-preview-09-2025",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } }
          },
          systemInstruction: "You are a helpful conversational AI assistant. Keep your responses concise and natural."
        },
        callbacks: {
          onopen: () => {
            this.isConnected = true;
            console.log("Live session opened");
          },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.modelTurn?.parts[0]?.text) {
              callbacks.onMessage(message.serverContent.modelTurn.parts[0].text);
            }
            if (message.serverContent?.modelTurn?.parts[0]?.inlineData?.data) {
              const base64Audio = message.serverContent.modelTurn.parts[0].inlineData.data;
              this.audioQueue.push(base64Audio);
              this.playNextInQueue();
              callbacks.onAudio(base64Audio);
            }
            if (message.serverContent?.interrupted) {
              this.audioQueue = [];
              this.isPlaying = false;
              callbacks.onInterrupted();
            }
          },
          onerror: (err) => {
            this.isConnected = false;
            callbacks.onError(err);
          },
          onclose: () => {
            this.isConnected = false;
            console.log("Live session closed");
          }
        }
      });
    } catch (err) {
      callbacks.onError(err);
    }
  }

  private async playNextInQueue() {
    if (this.isPlaying || this.audioQueue.length === 0 || !this.audioContext) return;

    this.isPlaying = true;
    const base64 = this.audioQueue.shift()!;
    const binaryString = window.atob(base64);
    const len = binaryString.length;
    const bytes = new Int16Array(len / 2);
    for (let i = 0; i < len; i += 2) {
      bytes[i / 2] = (binaryString.charCodeAt(i + 1) << 8) | binaryString.charCodeAt(i);
    }

    const float32 = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      float32[i] = bytes[i] / 32768.0;
    }

    const buffer = this.audioContext.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audioContext.destination);
    source.onended = () => {
      this.isPlaying = false;
      this.playNextInQueue();
    };
    source.start();
  }

  async sendAudio(base64Data: string) {
    if (this.session && this.isConnected) {
      await this.session.sendRealtimeInput({
        media: { data: base64Data, mimeType: 'audio/pcm;rate=16000' }
      });
    }
  }

  async sendImage(base64Data: string) {
    if (this.session && this.isConnected) {
      await this.session.sendRealtimeInput({
        media: { data: base64Data, mimeType: 'image/jpeg' }
      });
    }
  }

  disconnect() {
    if (this.session) {
      this.session.close();
      this.session = null;
    }
    this.isConnected = false;
  }
}
