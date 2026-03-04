import React, { useState, useRef, useEffect } from 'react';
import { Send, Loader2, Copy, Check, Trash2, Zap, MessageSquare } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { Settings } from '../types';
import { GoogleGenAI } from '@google/genai';

interface PlaygroundProps {
  settings: Settings;
}

interface Interaction {
  id: string;
  prompt: string;
  response: string;
  timestamp: number;
}

export default function Playground({ settings }: PlaygroundProps) {
  const [prompt, setPrompt] = useState('');
  const [response, setResponse] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [history, setHistory] = useState<Interaction[]>([]);
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem('Omniclaw_playground_history');
    if (saved) setHistory(JSON.parse(saved));
  }, []);

  useEffect(() => {
    localStorage.setItem('Omniclaw_playground_history', JSON.stringify(history));
  }, [history]);

  const handleRun = async () => {
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setResponse('');

    try {
      if (settings.provider === 'google') {
        const apiKey = settings.apiKey || process.env.GEMINI_API_KEY;
        if (!apiKey) throw new Error("API Key missing");

        const genAI = new GoogleGenAI({ apiKey });
        const result = await genAI.models.generateContent({
          model: settings.model,
          contents: [{ parts: [{ text: prompt }] }]
        });

        const text = result.text || "";
        setResponse(text);

        const newInteraction: Interaction = {
          id: Date.now().toString(),
          prompt,
          response: text,
          timestamp: Date.now()
        };
        setHistory(prev => [newInteraction, ...prev]);
      } else {
        // Mock for other providers
        await new Promise(r => setTimeout(r, 1500));
        const mockText = `This is a simulated response from ${settings.provider} (${settings.model}).\n\nIn a production environment, this would call the actual API endpoint.`;
        setResponse(mockText);
        setHistory(prev => [{
          id: Date.now().toString(),
          prompt,
          response: mockText,
          timestamp: Date.now()
        }, ...prev]);
      }
    } catch (error: any) {
      setResponse(`Error: ${error.message}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(response);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col h-full bg-bg">
      <div className="flex-1 overflow-y-auto py-12" ref={scrollRef}>
        <div className="max-w-6xl mx-auto px-6 md:px-12 space-y-12">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-500" />
              <h2 className="text-2xl font-medium tracking-tight">Model Playground</h2>
            </div>
            <div className="flex items-center gap-2 px-3 py-1 bg-white border border-line rounded-full">
              <span className="text-[10px] font-mono uppercase opacity-40">Active Model:</span>
              <span className="text-[10px] font-mono uppercase font-bold">{settings.model}</span>
            </div>
          </div>

          {/* Input Area */}
          <div className="bg-white border border-line rounded-3xl shadow-sm overflow-hidden focus-within:shadow-md transition-shadow">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter a custom prompt to test the model..."
              className="w-full p-6 bg-transparent border-none focus:ring-0 min-h-[120px] resize-none text-lg"
            />
            <div className="p-4 bg-black/5 flex justify-between items-center border-t border-line">
              <p className="text-xs opacity-40">Model: {settings.provider} / {settings.model}</p>
              <button
                onClick={handleRun}
                disabled={!prompt.trim() || isGenerating}
                className="px-6 py-2 bg-ink text-white rounded-xl font-medium flex items-center gap-2 hover:opacity-90 disabled:opacity-20 transition-all"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Run Prompt
              </button>
            </div>
          </div>

          {/* Response Area */}
          {(response || isGenerating) && (
            <div className="bg-white border border-line rounded-3xl shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-4">
              <div className="p-4 border-b border-line flex justify-between items-center bg-black/[0.02]">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 opacity-40" />
                  <span className="mono-label">Response</span>
                </div>
                <button
                  onClick={copyToClipboard}
                  className="p-2 hover:bg-black/5 rounded-lg transition-colors flex items-center gap-2 text-xs font-medium"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4 opacity-40" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="p-8 prose max-w-none">
                {isGenerating ? (
                  <div className="flex items-center gap-3 opacity-40 italic">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating response...
                  </div>
                ) : (
                  <ReactMarkdown>{response}</ReactMarkdown>
                )}
              </div>
            </div>
          )}

          {/* History */}
          {history.length > 0 && (
            <div className="pt-12 space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="mono-label">Recent Interactions</h3>
                <button
                  onClick={() => setHistory([])}
                  className="text-[10px] font-mono uppercase opacity-40 hover:opacity-100 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear History
                </button>
              </div>
              <div className="space-y-4">
                {history.map((item) => (
                  <div key={item.id} className="bg-white/40 border border-line rounded-2xl p-6 space-y-4">
                    <div className="flex items-start gap-4">
                      <div className="w-8 h-8 rounded-lg bg-black/5 flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold opacity-40">Q</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium opacity-80 break-words">{item.prompt}</p>
                      </div>
                    </div>
                    <div className="h-[1px] bg-line" />
                    <div className="flex items-start gap-4">
                      <div className="w-8 h-8 rounded-lg bg-ink text-white flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold">A</span>
                      </div>
                      <div className="flex-1 min-w-0 overflow-hidden text-sm opacity-60 line-clamp-3 prose-sm break-words">
                        <ReactMarkdown>{item.response}</ReactMarkdown>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
