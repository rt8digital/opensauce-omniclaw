/**
 * Channels Settings Component
 * Configuration for Slack, Discord, Email, WhatsApp, Telegram
 */

import React, { useState } from 'react';
import { MessageSquare, Send, Mail, Phone, Save, Plus, Trash2, Eye, EyeOff, QrCode, RefreshCw } from 'lucide-react';
import { getOmniclawService } from '../services/omniclaw';
import { WhatsAppConnector } from '../services/channels/whatsapp';
import { ChannelManagerConfig } from '../services/channels';

interface ChannelsSettingsProps {
  config: ChannelManagerConfig;
  onChange: (config: ChannelManagerConfig) => void;
}

export default function ChannelsSettings({ config, onChange }: ChannelsSettingsProps) {
  const [activeTab, setActiveTab] = useState<'slack' | 'discord' | 'email' | 'whatsapp' | 'telegram'>('slack');
  const [showTokens, setShowTokens] = useState<Record<string, boolean>>({});
  const [whatsappQr, setWhatsappQr] = useState<string | null>(null);
  const [whatsappQrDataUrl, setWhatsappQrDataUrl] = useState<string | null>(null);
  const [isConnectingWhatsapp, setIsConnectingWhatsapp] = useState(false);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);

  // Generate QR code locally when whatsappQr changes
  React.useEffect(() => {
    if (!whatsappQr) {
      setWhatsappQrDataUrl(null);
      return;
    }

    const generateQR = async () => {
      setIsGeneratingQr(true);
      try {
        const electronAPI = (window as any).electronAPI;
        if (electronAPI?.generateQRCode) {
          const result = await electronAPI.generateQRCode(whatsappQr, {
            width: 200,
            margin: 2,
            color: {
              dark: '#000000',
              light: '#ffffff'
            }
          });
          if (result.success) {
            setWhatsappQrDataUrl(result.dataUrl);
          } else {
            // Fallback to external API
            setWhatsappQrDataUrl(`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(whatsappQr)}`);
          }
        } else {
          // Fallback to external API if Electron API not available
          setWhatsappQrDataUrl(`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(whatsappQr)}`);
        }
      } catch (error) {
        console.error('Failed to generate QR code:', error);
        // Fallback to external API
        setWhatsappQrDataUrl(`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(whatsappQr)}`);
      } finally {
        setIsGeneratingQr(false);
      }
    };

    generateQR();
  }, [whatsappQr]);

  const toggleToken = (key: string) => {
    setShowTokens(prev => ({ ...prev, [key]: !prev[key] }));
  };

  React.useEffect(() => {
    if (activeTab === 'whatsapp' && config.whatsapp?.enabled && config.whatsapp?.useBaileys) {
      const omniclaw = getOmniclawService();
      const whatsapp = omniclaw.getChannels()?.getConnector('whatsapp') as WhatsAppConnector;

      if (whatsapp) {
        const cleanup = whatsapp.onQr((qr) => {
          setWhatsappQr(qr);
        });
        return cleanup;
      }
    }
  }, [activeTab, config.whatsapp?.enabled, config.whatsapp?.useBaileys]);

  const updateChannel = (channel: keyof ChannelManagerConfig, updates: any) => {
    onChange({
      ...config,
      [channel]: { ...config[channel], ...updates },
    });
  };

  const channels = [
    { id: 'slack' as const, name: 'Slack', icon: MessageSquare, color: 'bg-purple-500' },
    { id: 'discord' as const, name: 'Discord', icon: MessageSquare, color: 'bg-indigo-500' },
    { id: 'email' as const, name: 'Email', icon: Mail, color: 'bg-blue-500' },
    { id: 'whatsapp' as const, name: 'WhatsApp', icon: Phone, color: 'bg-green-500' },
    { id: 'telegram' as const, name: 'Telegram', icon: Send, color: 'bg-sky-500' },
  ];

  const renderSlackSettings = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Enable Slack</label>
        <button
          onClick={() => updateChannel('slack', { enabled: !config.slack?.enabled })}
          className={`w-10 h-5 rounded-full transition-colors relative ${config.slack?.enabled ? 'bg-emerald-500' : 'bg-black/10'
            }`}
        >
          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${config.slack?.enabled ? 'left-6' : 'left-1'
            }`} />
        </button>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Bot Token</label>
        <div className="flex gap-2">
          <input
            type={showTokens['slack-bot'] ? 'text' : 'password'}
            value={config.slack?.botToken || ''}
            onChange={(e) => updateChannel('slack', { botToken: e.target.value })}
            placeholder="xoxb-..."
            className="flex-1 px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
          />
          <button
            onClick={() => toggleToken('slack-bot')}
            className="px-3 py-2 bg-black/5 border border-line rounded-lg hover:bg-black/10"
          >
            {showTokens['slack-bot'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        <p className="text-[10px] opacity-40 mt-1">Get from https://api.slack.com/apps</p>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">App Token (Socket Mode)</label>
        <div className="flex gap-2">
          <input
            type={showTokens['slack-app'] ? 'text' : 'password'}
            value={config.slack?.appToken || ''}
            onChange={(e) => updateChannel('slack', { appToken: e.target.value })}
            placeholder="xapp-..."
            className="flex-1 px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
          />
          <button
            onClick={() => toggleToken('slack-app')}
            className="px-3 py-2 bg-black/5 border border-line rounded-lg hover:bg-black/10"
          >
            {showTokens['slack-app'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Signing Secret (optional)</label>
        <input
          type={showTokens['slack-sign'] ? 'text' : 'password'}
          value={config.slack?.signingSecret || ''}
          onChange={(e) => updateChannel('slack', { signingSecret: e.target.value })}
          placeholder="Used for webhook verification"
          className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
        />
      </div>
    </div>
  );

  const renderDiscordSettings = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Enable Discord</label>
        <button
          onClick={() => updateChannel('discord', { enabled: !config.discord?.enabled })}
          className={`w-10 h-5 rounded-full transition-colors relative ${config.discord?.enabled ? 'bg-emerald-500' : 'bg-black/10'
            }`}
        >
          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${config.discord?.enabled ? 'left-6' : 'left-1'
            }`} />
        </button>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Bot Token</label>
        <div className="flex gap-2">
          <input
            type={showTokens['discord-bot'] ? 'text' : 'password'}
            value={config.discord?.botToken || ''}
            onChange={(e) => updateChannel('discord', { botToken: e.target.value })}
            placeholder="Bot token from Discord Developer Portal"
            className="flex-1 px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
          />
          <button
            onClick={() => toggleToken('discord-bot')}
            className="px-3 py-2 bg-black/5 border border-line rounded-lg hover:bg-black/10"
          >
            {showTokens['discord-bot'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        <p className="text-[10px] opacity-40 mt-1">Get from https://discord.com/developers/applications</p>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Client ID</label>
        <input
          type="text"
          value={config.discord?.clientId || ''}
          onChange={(e) => updateChannel('discord', { clientId: e.target.value })}
          placeholder="Application ID"
          className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
        />
      </div>
    </div>
  );

  const renderEmailSettings = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Enable Email</label>
        <button
          onClick={() => updateChannel('email', { enabled: !config.email?.enabled })}
          className={`w-10 h-5 rounded-full transition-colors relative ${config.email?.enabled ? 'bg-emerald-500' : 'bg-black/10'
            }`}
        >
          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${config.email?.enabled ? 'left-6' : 'left-1'
            }`} />
        </button>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Provider</label>
        <select
          value={config.email?.provider || 'gmail'}
          onChange={(e) => updateChannel('email', { provider: e.target.value })}
          className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
        >
          <option value="gmail">Gmail (OAuth2)</option>
          <option value="imap">IMAP/SMTP</option>
        </select>
      </div>

      {config.email?.provider === 'gmail' ? (
        <>
          <div>
            <label className="text-[10px] opacity-60 mb-1 block">OAuth Client ID</label>
            <input
              type="text"
              value={config.email?.clientId || ''}
              onChange={(e) => updateChannel('email', { clientId: e.target.value })}
              placeholder="Google Cloud Console Client ID"
              className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
            />
          </div>
          <div>
            <label className="text-[10px] opacity-60 mb-1 block">OAuth Client Secret</label>
            <input
              type="password"
              value={config.email?.clientSecret || ''}
              onChange={(e) => updateChannel('email', { clientSecret: e.target.value })}
              placeholder="Google Cloud Console Client Secret"
              className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
            />
          </div>
          <div>
            <label className="text-[10px] opacity-60 mb-1 block">Refresh Token</label>
            <input
              type="password"
              value={config.email?.refreshToken || ''}
              onChange={(e) => updateChannel('email', { refreshToken: e.target.value })}
              placeholder="OAuth refresh token"
              className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
            />
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] opacity-60 mb-1 block">IMAP Host</label>
              <input
                type="text"
                value={config.email?.imapHost || ''}
                onChange={(e) => updateChannel('email', { imapHost: e.target.value })}
                placeholder="imap.gmail.com"
                className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
              />
            </div>
            <div>
              <label className="text-[10px] opacity-60 mb-1 block">IMAP Port</label>
              <input
                type="number"
                value={config.email?.imapPort || 993}
                onChange={(e) => updateChannel('email', { imapPort: parseInt(e.target.value) })}
                placeholder="993"
                className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] opacity-60 mb-1 block">Username</label>
            <input
              type="text"
              value={config.email?.username || ''}
              onChange={(e) => updateChannel('email', { username: e.target.value })}
              placeholder="your@email.com"
              className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
            />
          </div>
          <div>
            <label className="text-[10px] opacity-60 mb-1 block">Password</label>
            <input
              type="password"
              value={config.email?.password || ''}
              onChange={(e) => updateChannel('email', { password: e.target.value })}
              placeholder="App password recommended"
              className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
            />
          </div>
        </>
      )}
    </div>
  );

  const renderWhatsAppSettings = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Enable WhatsApp</label>
        <button
          onClick={() => {
            const isEnabling = !config.whatsapp?.enabled;
            updateChannel('whatsapp', {
              enabled: isEnabling,
              // Set default values when enabling for the first time
              ...(isEnabling && {
                useBaileys: true,
                useBusinessAPI: false,
                dmPolicy: 'open',
              })
            });
          }}
          className={`w-10 h-5 rounded-full transition-colors relative ${config.whatsapp?.enabled ? 'bg-emerald-500' : 'bg-black/10'
            }`}
        >
          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${config.whatsapp?.enabled ? 'left-6' : 'left-1'
            }`} />
        </button>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Connection Method</label>
        <select
          value={config.whatsapp?.useBusinessAPI ? 'business' : 'baileys'}
          onChange={(e) => updateChannel('whatsapp', {
            useBusinessAPI: e.target.value === 'business',
            useBaileys: e.target.value === 'baileys',
          })}
          className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
        >
          <option value="business">WhatsApp Business API</option>
          <option value="baileys">Personal (Baileys)</option>
        </select>
      </div>

      {config.whatsapp?.useBusinessAPI ? (
        <div>
          <label className="text-[10px] opacity-60 mb-1 block">Business API Token</label>
          <input
            type="password"
            value={config.whatsapp?.botToken || ''}
            onChange={(e) => updateChannel('whatsapp', { botToken: e.target.value })}
            placeholder="Meta Business Suite token"
            className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
          />
          <p className="text-[10px] opacity-40 mt-1">Get from Meta Business Suite</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label className="text-[10px] opacity-60 mb-1 block">Phone Number (with country code)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={config.whatsapp?.phoneNumber || ''}
                onChange={(e) => updateChannel('whatsapp', { phoneNumber: e.target.value })}
                placeholder="+1234567890"
                className="flex-1 px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
              />
              <button
                onClick={async () => {
                  setIsConnectingWhatsapp(true);
                  setWhatsappQr(null);
                  try {
                    // Get existing service instance (don't reconfigure)
                    const omniclaw = getOmniclawService();

                    let whatsapp = omniclaw.getChannels()?.getConnector('whatsapp') as WhatsAppConnector;

                    if (!whatsapp) {
                      throw new Error('WhatsApp connector could not be initialized. Please ensure it is enabled.');
                    }

                    await whatsapp.connect();
                  } catch (err: any) {
                    alert('Connection failed: ' + err.message);
                  } finally {
                    setIsConnectingWhatsapp(false);
                  }
                }}
                disabled={isConnectingWhatsapp || !config.whatsapp?.enabled}
                className="px-3 py-2 bg-emerald-600 text-white rounded-lg text-xs font-medium hover:bg-emerald-700 transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                {isConnectingWhatsapp ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Phone className="w-3 h-3" />}
                Connect
              </button>
            </div>
            <p className="text-[10px] opacity-40 mt-1">Make sure WhatsApp is enabled above, then click Connect to see the QR code.</p>
          </div>

          {whatsappQr && (
            <div className="p-4 bg-white border border-line rounded-xl flex flex-col items-center gap-4 shadow-sm animate-in fade-in zoom-in duration-300">
              <div className="text-center space-y-1">
                <p className="text-xs font-bold text-ink">Scan this QR code</p>
                <p className="text-[10px] opacity-50">Open WhatsApp on your phone &gt; Linked Devices &gt; Link a Device</p>
              </div>
              <div className="bg-white p-2 border-4 border-emerald-500 rounded-lg">
                {whatsappQrDataUrl && !isGeneratingQr ? (
                  <img
                    src={whatsappQrDataUrl}
                    alt="WhatsApp QR Code"
                    className="w-48 h-48"
                  />
                ) : (
                  <div className="w-48 h-48 bg-gray-100 flex items-center justify-center">
                    <RefreshCw className="w-8 h-8 text-gray-400 animate-spin" />
                  </div>
                )}
              </div>
              <button
                onClick={() => setWhatsappQr(null)}
                className="text-[10px] text-ink/40 hover:text-ink transition-colors font-medium"
              >
                Clear QR
              </button>
            </div>
          )}

          <div className="p-3 bg-red-50 border border-red-100 rounded-lg">
            <h4 className="text-[10px] font-bold text-red-800 uppercase tracking-wider mb-2">Danger Zone</h4>
            <button
              onClick={async () => {
                if (confirm('Are you sure you want to log out and remove all WhatsApp session data? You will need to scan the QR code again next time.')) {
                  try {
                    await (window as any).electronAPI.whatsappLogout({ sessionId: 'default' });
                    alert('WhatsApp session removed successfully.');
                  } catch (err: any) {
                    alert('Failed to remove session: ' + err.message);
                  }
                }
              }}
              className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 transition-colors w-full justify-center"
            >
              <Trash2 className="w-3 h-3" />
              Log Out & Remove Session
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const renderTelegramSettings = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Enable Telegram</label>
        <button
          onClick={() => updateChannel('telegram', { enabled: !config.telegram?.enabled })}
          className={`w-10 h-5 rounded-full transition-colors relative ${config.telegram?.enabled ? 'bg-emerald-500' : 'bg-black/10'
            }`}
        >
          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${config.telegram?.enabled ? 'left-6' : 'left-1'
            }`} />
        </button>
      </div>

      <div>
        <label className="text-[10px] opacity-60 mb-1 block">Bot Token</label>
        <input
          type="password"
          value={config.telegram?.botToken || ''}
          onChange={(e) => updateChannel('telegram', { botToken: e.target.value })}
          placeholder="Get from @BotFather"
          className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
        />
        <p className="text-[10px] opacity-40 mt-1">Create a bot with @BotFather on Telegram</p>
      </div>

      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Use Webhook</label>
        <button
          onClick={() => updateChannel('telegram', { useWebhook: !config.telegram?.useWebhook })}
          className={`w-10 h-5 rounded-full transition-colors relative ${config.telegram?.useWebhook ? 'bg-emerald-500' : 'bg-black/10'
            }`}
        >
          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${config.telegram?.useWebhook ? 'left-6' : 'left-1'
            }`} />
        </button>
      </div>

      {config.telegram?.useWebhook && (
        <div>
          <label className="text-[10px] opacity-60 mb-1 block">Webhook URL</label>
          <input
            type="url"
            value={config.telegram?.webhookUrl || ''}
            onChange={(e) => updateChannel('telegram', { webhookUrl: e.target.value })}
            placeholder="https://your-domain.com/telegram/webhook"
            className="w-full px-3 py-2 bg-white border border-line rounded-lg text-sm outline-none focus:ring-1 focus:ring-ink"
          />
          <p className="text-[10px] opacity-40 mt-1">HTTPS required for webhooks</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Channel Tabs */}
      <div className="flex gap-2 border-b border-line pb-4">
        {channels.map((channel) => {
          const Icon = channel.icon;
          const isEnabled = config[channel.id]?.enabled;

          return (
            <button
              key={channel.id}
              onClick={() => setActiveTab(channel.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all text-sm font-medium ${activeTab === channel.id
                ? 'bg-white shadow-sm border border-line'
                : 'hover:bg-black/5 opacity-60'
                }`}
            >
              <div className={`w-2 h-2 rounded-full ${channel.color} ${isEnabled ? '' : 'opacity-30'}`} />
              <Icon className="w-4 h-4" />
              {channel.name}
            </button>
          );
        })}
      </div>

      {/* Settings Panel */}
      <div className="p-4 bg-black/5 rounded-xl">
        {activeTab === 'slack' && renderSlackSettings()}
        {activeTab === 'discord' && renderDiscordSettings()}
        {activeTab === 'email' && renderEmailSettings()}
        {activeTab === 'whatsapp' && renderWhatsAppSettings()}
        {activeTab === 'telegram' && renderTelegramSettings()}
      </div>

      {/* Status Info */}
      <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
        <p className="text-[10px] text-blue-800">
          <strong>Tip:</strong> Configure your channel credentials here. The agent will automatically connect to enabled channels on startup.
          All credentials are stored locally and never sent to external servers.
        </p>
      </div>
    </div>
  );
}
